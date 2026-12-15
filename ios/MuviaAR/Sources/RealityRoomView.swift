import ARKit
import Combine
import RealityKit
import SwiftUI
import UIKit

@MainActor
final class RoomSessionController: ObservableObject {
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var loadedCount = 0

    fileprivate weak var arView: ARView?
    private var floorAnchor: AnchorEntity?
    private var loadTask: Task<Void, Never>?
    private var currentRequest: RoomRequest = .defaultDemo

    func apply(request: RoomRequest) {
        currentRequest = request
        reloadScene()
    }

    func reloadScene() {
        loadTask?.cancel()
        errorMessage = nil
        guard let arView else { return }

        if let existing = floorAnchor {
            arView.scene.removeAnchor(existing)
        }
        let anchor = AnchorEntity(
            .plane(.horizontal, classification: .any, minimumBounds: SIMD2<Float>(0.25, 0.25))
        )
        arView.scene.addAnchor(anchor)
        floorAnchor = anchor

        let request = currentRequest
        isLoading = true
        loadedCount = 0

        loadTask = Task { [weak self] in
            guard let self else { return }
            do {
                let pieces = try await self.buildPieces(for: request)
                if Task.isCancelled { return }
                self.placeIndependently(pieces, on: anchor, in: arView)
                self.loadedCount = pieces.count
                self.isLoading = false
            } catch is CancellationError {
                return
            } catch {
                self.isLoading = false
                self.errorMessage = "Could not load one or more USDZ models."
            }
        }
    }

    private func buildPieces(for request: RoomRequest) async throws -> [ModelEntity] {
        if request.items.isEmpty {
            return DemoFurnitureFactory.makeDemoSet(count: request.demoCount)
        }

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

        var pieces: [ModelEntity] = []
        for localURL in downloadedFiles {
            try Task.checkCancellation()
            let entity = try await loadEntity(from: localURL)
            pieces.append(DemoFurnitureFactory.wrapInteractivePiece(entity))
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

    private func placeIndependently(
        _ pieces: [ModelEntity],
        on anchor: AnchorEntity,
        in arView: ARView
    ) {
        let gap: Float = 0.22
        let widths = pieces.map { max($0.visualBounds(relativeTo: $0).extents.x, 0.35) }
        let totalWidth = widths.reduce(0, +) + Float(max(pieces.count - 1, 0)) * gap
        var cursor = -totalWidth / 2

        for (index, piece) in pieces.enumerated() {
            let width = widths[index]
            piece.position = SIMD3<Float>(cursor + width / 2, 0, 0)
            cursor += width + gap
            anchor.addChild(piece)
            // Install RealityKit's native Quick Look-style gestures per individual piece.
            arView.installGestures([.translation, .rotation, .scale], for: piece)
        }
    }
}

struct RealityRoomContainer: UIViewRepresentable {
    let controller: RoomSessionController
    let initialRequest: RoomRequest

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
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        coaching.session = arView.session
        coaching.goal = .horizontalPlane
        arView.addSubview(coaching)

        controller.arView = arView
        controller.apply(request: initialRequest)
        return arView
    }

    func updateUIView(_ uiView: ARView, context: Context) {}
}
