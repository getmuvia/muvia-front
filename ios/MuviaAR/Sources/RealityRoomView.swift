import ARKit
import Combine
import RealityKit
import SwiftUI
import UIKit

@MainActor
final class RoomSessionController: ObservableObject {
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published private(set) var catalog: CatalogInteraction?
    @Published private(set) var demoCount = 0

    fileprivate weak var arView: ARView?
    private var demoAnchor: AnchorEntity?
    private var demoGestures: [UIGestureRecognizer] = []
    private var loadTask: Task<Void, Never>?
    private var currentRequest: RoomRequest = .defaultDemo

    func apply(request: RoomRequest) {
        currentRequest = request
        reloadScene()
    }

    func clearScene() {
        loadTask?.cancel()
        loadTask = nil
        catalog?.detach()
        catalog = nil
        for gesture in demoGestures {
            gesture.view?.removeGestureRecognizer(gesture)
        }
        demoGestures.removeAll()
        if let demoAnchor { arView?.scene.removeAnchor(demoAnchor) }
        demoAnchor = nil
        demoCount = 0
        errorMessage = nil
        isLoading = false
    }

    func reloadScene() {
        clearScene()
        guard let arView else { return }
        let request = currentRequest
        if request.items.isEmpty {
            placeDemo(count: request.demoCount, in: arView)
            return
        }

        isLoading = true
        loadTask = Task { [weak self, weak arView] in
            guard let self else { return }
            do {
                let pieces = try await self.buildPieces(for: request)
                guard !Task.isCancelled, let arView else { return }
                self.catalog = CatalogInteraction(
                    view: arView, pieces: pieces, titles: request.items.map(\.title)
                )
                self.isLoading = false
            } catch {
                guard !Task.isCancelled else { return }
                self.isLoading = false
                self.errorMessage = "Could not load one or more USDZ models."
            }
        }
    }

    private func buildPieces(for request: RoomRequest) async throws -> [CatalogPiece] {
        var downloadedFiles: [URL] = []
        defer {
            for file in downloadedFiles {
                try? FileManager.default.removeItem(at: file)
            }
        }

        for item in request.items {
            try Task.checkCancellation()
            let localURL = try await downloadUsdz(from: item.modelURL)
            downloadedFiles.append(localURL)
        }

        var pieces: [CatalogPiece] = []
        for localURL in downloadedFiles {
            try Task.checkCancellation()
            let entity = try await loadEntity(from: localURL)
            try Task.checkCancellation()
            pieces.append(try CatalogPiece(content: entity))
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

    private func placeDemo(count: Int, in arView: ARView) {
        let pieces = DemoFurnitureFactory.makeDemoSet(count: count)
        let anchor = AnchorEntity(
            .plane(.horizontal, classification: .any, minimumBounds: SIMD2<Float>(0.25, 0.25))
        )
        arView.scene.addAnchor(anchor)
        demoAnchor = anchor
        demoCount = pieces.count
        let gap: Float = 0.22
        let widths = pieces.map { max($0.visualBounds(relativeTo: $0).extents.x, 0.35) }
        let totalWidth = widths.reduce(0, +) + Float(max(pieces.count - 1, 0)) * gap
        var cursor = -totalWidth / 2

        for (index, piece) in pieces.enumerated() {
            let width = widths[index]
            piece.position = SIMD3<Float>(cursor + width / 2, 0, 0)
            cursor += width + gap
            anchor.addChild(piece)
            for gesture in arView.installGestures([.translation, .rotation, .scale], for: piece) {
                demoGestures.append(gesture)
            }
        }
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

        controller.arView = arView
        Task { @MainActor [weak arView] in
            guard let arView, controller.arView === arView else { return }
            controller.reloadScene()
        }
        return arView
    }

    func updateUIView(_ uiView: ARView, context: Context) {}
}
