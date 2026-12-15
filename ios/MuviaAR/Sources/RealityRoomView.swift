import ARKit
import Combine
import RealityKit
import SwiftUI
import UIKit

@MainActor
final class RoomSessionController: NSObject, ObservableObject {
    @Published private(set) var isLoading = false
    @Published private(set) var errorMessage: String?
    @Published private(set) var pieceCount = 0
    @Published private(set) var comparisonIndex: Int?
    @Published private(set) var selectedTitle: String?
    @Published private(set) var showsTouchAreas = false

    fileprivate weak var arView: ARView?
    private var anchor: AnchorEntity?
    private var gestures: [UIGestureRecognizer] = []
    private var available: [RoomPiece] = []
    private var displayed: [RoomPiece] = []
    private var loadTask: Task<Void, Never>?
    private var currentRequest: RoomRequest = .defaultDemo

    func apply(request: RoomRequest) {
        currentRequest = request
        reloadScene()
    }

    func clearScene() {
        loadTask?.cancel()
        loadTask = nil
        removePieces()
        if let anchor { arView?.scene.removeAnchor(anchor) }
        anchor = nil
        available.removeAll()
        comparisonIndex = nil
        errorMessage = nil
        isLoading = false
    }

    func reloadScene() {
        clearScene()
        guard arView != nil else { return }
        let request = currentRequest
        isLoading = true
        loadTask = Task { [weak self] in
            guard let self else { return }
            do {
                let pieces = try await self.buildPieces(for: request)
                guard !Task.isCancelled, let view = self.arView else { return }
                self.available = pieces
                let anchor = AnchorEntity(
                    .plane(.horizontal, classification: .any, minimumBounds: SIMD2<Float>(0.25, 0.25))
                )
                view.scene.addAnchor(anchor)
                self.anchor = anchor
                self.showPieces(comparing: nil)
                self.isLoading = false
            } catch {
                guard !Task.isCancelled else { return }
                self.isLoading = false
                self.errorMessage = "Could not load one or more USDZ models."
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
        guard let anchor, let arView else { return }
        let pieces: [RoomPiece]
        if let index {
            guard currentRequest.items.indices.contains(index), available.indices.contains(index) else { return }
            do {
                let chair = try RoomPiece(content: DemoFurnitureFactory.makeReferenceChair())
                pieces = [chair, available[index]]
            } catch {
                errorMessage = "Could not create the reference chair."
                return
            }
        } else {
            pieces = available
        }

        removePieces()
        comparisonIndex = index
        displayed = pieces
        pieceCount = pieces.count
        RoomPiece.arrange(pieces, on: anchor)
        for piece in pieces {
            for gesture in arView.installGestures([.translation, .rotation, .scale], for: piece.root) {
                gesture.addTarget(self, action: #selector(gestureBegan(_:)))
                gestures.append(gesture)
            }
        }
        // Selection only drives feedback. RealityKit owns hit testing for all transforms.
        let tap = UITapGestureRecognizer(target: self, action: #selector(highlightTap(_:)))
        tap.cancelsTouchesInView = false
        arView.addGestureRecognizer(tap)
        gestures.append(tap)
    }

    private func removePieces() {
        for gesture in gestures {
            gesture.view?.removeGestureRecognizer(gesture)
        }
        gestures.removeAll()
        for piece in displayed {
            piece.marker.isEnabled = false
            piece.root.removeFromParent()
        }
        displayed.removeAll()
        selectedTitle = nil
        pieceCount = 0
    }

    @objc private func gestureBegan(_ sender: UIGestureRecognizer) {
        guard sender.state == .began, let gesture = sender as? any EntityGestureRecognizer else { return }
        highlight(gesture.entity)
    }

    @objc private func highlightTap(_ tap: UITapGestureRecognizer) {
        guard let arView else { return }
        highlight(arView.entity(at: tap.location(in: arView)))
    }

    private func highlight(_ entity: Entity?) {
        selectedTitle = nil
        for piece in displayed {
            let selected = piece.root === entity
            piece.marker.isEnabled = selected
            if selected { selectedTitle = piece.title }
        }
    }

    private func buildPieces(for request: RoomRequest) async throws -> [RoomPiece] {
        if request.items.isEmpty {
            return try DemoFurnitureFactory.makeDemoSet(count: request.demoCount).map {
                try RoomPiece(content: $0)
            }
        }

        var pieces: [RoomPiece] = []
        for item in request.items {
            try Task.checkCancellation()
            let localURL = try await downloadUsdz(from: item.modelURL)
            defer { try? FileManager.default.removeItem(at: localURL) }
            try Task.checkCancellation()
            let entity = try await loadEntity(from: localURL)
            try Task.checkCancellation()
            pieces.append(try RoomPiece(content: entity, title: item.title))
        }
        return pieces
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
