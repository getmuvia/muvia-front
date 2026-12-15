import ARKit
import Combine
import RealityKit
import SwiftUI
import UIKit

@MainActor
final class RoomSessionController: ObservableObject {
    @Published private(set) var request = RoomRequest.defaultDemo
    @Published private(set) var pieces: [Int: RoomPiece] = [:]
    @Published private(set) var pending: [Int: Task<Void, Never>] = [:]
    @Published private(set) var failed = Set<Int>()
    @Published private(set) var comparisonIndex: Int?
    @Published private(set) var showsTouchAreas = false
    @Published private(set) var sceneFailed = false

    let gestures = RoomGestures()
    fileprivate weak var arView: ARView?
    private var anchor: AnchorEntity?
    private var comparisonTransform: Transform?

    func apply(request: RoomRequest) {
        self.request = request
        reloadScene()
    }

    func clearScene() {
        for task in pending.values { task.cancel() }
        pending.removeAll()
        failed.removeAll()
        gestures.detach()
        if let anchor { arView?.scene.removeAnchor(anchor) }
        anchor = nil
        pieces.removeAll()
        comparisonIndex = nil
        comparisonTransform = nil
        sceneFailed = false
    }

    func reloadScene() {
        clearScene()
        guard let arView else { return }
        let floor = AnchorEntity(
            .plane(.horizontal, classification: .any, minimumBounds: SIMD2<Float>(0.25, 0.25))
        )
        arView.scene.addAnchor(floor)
        anchor = floor
        gestures.attach(to: arView)

        // The catalog starts empty. Only the built-in demo is populated automatically.
        guard request.items.isEmpty else { return }
        do {
            let demo = try DemoFurnitureFactory.makeDemoSet(count: request.demoCount).map {
                try RoomPiece(content: $0)
            }
            RoomPiece.arrange(demo, on: floor)
            for (index, piece) in demo.enumerated() {
                pieces[index] = piece
                gestures.install(for: piece)
            }
        } catch {
            sceneFailed = true
        }
    }

    func togglePiece(at index: Int) {
        guard comparisonIndex == nil, request.items.indices.contains(index), anchor != nil else { return }
        if let task = pending.removeValue(forKey: index) {
            task.cancel()
            return
        }
        if let piece = pieces.removeValue(forKey: index) {
            gestures.remove(piece)
            return
        }

        failed.remove(index)
        let item = request.items[index]
        pending[index] = Task { [weak self] in
            guard let self else { return }
            defer {
                // An earlier cancelled task must never clear a newer request for the same item.
                if !Task.isCancelled { self.pending[index] = nil }
            }
            do {
                try Task.checkCancellation()
                let localURL = try await self.downloadUsdz(from: item.modelURL)
                defer { try? FileManager.default.removeItem(at: localURL) }
                try Task.checkCancellation()
                let entity = try await self.loadEntity(from: localURL)
                try Task.checkCancellation()
                let piece = try RoomPiece(content: entity, title: item.title)
                guard let anchor = self.anchor, let view = self.arView else { return }
                piece.place(on: anchor, in: view, alongside: Array(self.pieces.values))
                self.pieces[index] = piece
                self.gestures.install(for: piece)
                self.gestures.highlight(piece)
            } catch {
                if !Task.isCancelled { self.failed.insert(index) }
            }
        }
    }

    func toggleTouchAreas() {
        showsTouchAreas.toggle()
        if showsTouchAreas {
            arView?.debugOptions.insert(.showPhysics)
        } else {
            arView?.debugOptions.remove(.showPhysics)
        }
    }

    func showPieces(comparing index: Int?) {
        guard let anchor, pending.isEmpty else { return }
        if let index, pieces[index] == nil { return }

        gestures.removeAll()
        if let comparisonIndex, let comparisonTransform {
            pieces[comparisonIndex]?.root.transform = comparisonTransform
        }
        comparisonIndex = index
        comparisonTransform = nil

        if let index, let piece = pieces[index] {
            do {
                let chair = try RoomPiece(content: DemoFurnitureFactory.makeReferenceChair())
                comparisonTransform = piece.root.transform
                RoomPiece.arrange([chair, piece], on: anchor)
                gestures.install(for: chair)
                gestures.install(for: piece)
            } catch {
                sceneFailed = true
            }
        } else {
            for piece in pieces.values {
                anchor.addChild(piece.root)
                gestures.install(for: piece)
            }
        }
    }

    private func loadEntity(from url: URL) async throws -> Entity {
        if #available(iOS 18.0, *) {
            return try await Entity(contentsOf: url)
        } else {
            for try await entity in Entity.loadAsync(contentsOf: url).values {
                return entity
            }
            try Task.checkCancellation()
            throw URLError(.cannotDecodeContentData)
        }
    }

    private nonisolated func downloadUsdz(from remoteURL: URL) async throws -> URL {
        let (temporaryURL, response) = try await URLSession.shared.download(from: remoteURL)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw URLError(.badServerResponse)
        }
        let destination = FileManager.default.temporaryDirectory
            .appendingPathComponent("\(UUID().uuidString).usdz")
        if FileManager.default.fileExists(atPath: destination.path) {
            try FileManager.default.removeItem(at: destination)
        }
        try FileManager.default.moveItem(at: temporaryURL, to: destination)
        return destination
    }
}

struct RealityRoomContainer: UIViewRepresentable {
    let controller: RoomSessionController

    func makeCoordinator() -> RoomSessionController { controller }

    static func dismantleUIView(_ uiView: ARView, coordinator: RoomSessionController) {
        uiView.session.pause()
        if coordinator.arView === uiView {
            coordinator.clearScene()
            coordinator.arView = nil
        }
    }

    func makeUIView(context: Context) -> ARView {
        let arView = ARView(
            frame: .zero,
            cameraMode: .ar,
            automaticallyConfigureSession: false
        )

        let configuration = ARWorldTrackingConfiguration()
        configuration.planeDetection = [.horizontal]
        configuration.environmentTexturing = .automatic
        if ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) {
            configuration.sceneReconstruction = .mesh
            arView.environment.sceneUnderstanding.options.insert(.occlusion)
        }
        if ARWorldTrackingConfiguration.supportsFrameSemantics(.personSegmentationWithDepth) {
            configuration.frameSemantics.insert(.personSegmentationWithDepth)
        }
        arView.environment.sceneUnderstanding.options.insert(.receivesLighting)
        arView.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])

        let coaching = ARCoachingOverlayView()
        coaching.frame = arView.bounds
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        coaching.session = arView.session
        coaching.goal = .horizontalPlane
        arView.addSubview(coaching)

        if controller.showsTouchAreas { arView.debugOptions.insert(.showPhysics) }
        controller.arView = arView
        Task { @MainActor [weak arView] in
            guard let arView, controller.arView === arView else { return }
            controller.reloadScene()
        }
        return arView
    }

    func updateUIView(_ uiView: ARView, context: Context) {}
}
