import ARKit
import Foundation
import RealityKit
import UIKit
import simd

/// The USDZ and demo paths both end in a single floor-centered gesture target.
@MainActor
struct RoomPiece {
    let root: ModelEntity
    private let touchArea: CollisionComponent
    let marker = Entity()
    let size: SIMD3<Float>
    let title: String?

    init(content: Entity, title: String? = nil) throws {
        guard let visual = Self.copyVisuals(from: content) else {
            throw URLError(.cannotDecodeContentData)
        }
        let container = ModelEntity()
        container.addChild(visual)
        let bounds = visual.visualBounds(relativeTo: container)
        let extent = bounds.extents
        guard extent.x.isFinite, extent.y.isFinite, extent.z.isFinite,
              extent.x >= 0, extent.y >= 0, extent.z >= 0, simd_length_squared(extent) > 0 else {
            throw URLError(.cannotDecodeContentData)
        }

        self.title = title
        root = container
        size = extent
        visual.position -= SIMD3<Float>(bounds.center.x, bounds.min.y, bounds.center.z)

        // Keep the demo's minimum grab area without scaling the visible model.
        let box = ShapeResource.generateBox(size: simd_max(extent, SIMD3<Float>(repeating: 0.16)))
            .offsetBy(translation: SIMD3<Float>(0, extent.y / 2, 0))
        touchArea = CollisionComponent(shapes: [box])
        root.collision = touchArea
        addSelectionMarker()
    }

    var isLocked: Bool { root.collision == nil }

    func setLocked(_ locked: Bool) {
        root.collision = locked ? nil : touchArea
    }

    // Keep local transforms and shared mesh/material resources. Do not import anchors,
    // lights, cameras, physics bodies or competing collision targets from the file.
    private static func copyVisuals(from source: Entity) -> Entity? {
        guard source.isEnabled else { return nil }
        let node = Entity()
        node.transform = source.transform
        if let model = source.components[ModelComponent.self] {
            node.components.set(model)
        }
        for child in source.children {
            if let visual = copyVisuals(from: child) {
                node.addChild(visual)
            }
        }
        return node.components[ModelComponent.self] == nil && node.children.isEmpty ? nil : node
    }

    private func addSelectionMarker() {
        let material = UnlitMaterial(color: .systemMint)
        let width = size.x + 0.04
        let depth = size.z + 0.04
        let horizontal = MeshResource.generateBox(width: width, height: 0.006, depth: 0.012)
        let vertical = MeshResource.generateBox(width: 0.012, height: 0.006, depth: depth)
        for side: Float in [-0.5, 0.5] {
            let end = ModelEntity(mesh: horizontal, materials: [material])
            end.position = SIMD3<Float>(0, 0.01, side * depth)
            marker.addChild(end)
            let edge = ModelEntity(mesh: vertical, materials: [material])
            edge.position = SIMD3<Float>(side * width, 0.01, 0)
            marker.addChild(edge)
        }
        marker.isEnabled = false
        root.addChild(marker)
    }

    /// Find a free spot near the camera's floor hit without reflowing existing pieces.
    func place(on anchor: AnchorEntity, in view: ARView, alongside pieces: [RoomPiece]) {
        var center = SIMD3<Float>.zero
        let point = CGPoint(x: view.bounds.midX, y: view.bounds.height * 0.65)
        if anchor.isAnchored,
           let hit = view.raycast(from: point, allowing: .existingPlaneGeometry, alignment: .horizontal).first {
            let position = hit.worldTransform.columns.3
            let local = anchor.convert(position: SIMD3<Float>(position.x, position.y, position.z), from: nil)
            if abs(local.y) < 0.15 { center = SIMD3<Float>(local.x, 0, local.z) }
        }

        let gap: Float = 0.22
        let bounds = pieces.map { $0.root.visualBounds(relativeTo: anchor) }
        var candidates = [center]
        for box in bounds {
            let x = size.x / 2 + gap
            let z = size.z / 2 + gap
            candidates.append(SIMD3<Float>(box.max.x + x, 0, center.z))
            candidates.append(SIMD3<Float>(box.min.x - x, 0, center.z))
            candidates.append(SIMD3<Float>(center.x, 0, box.min.z - z))
            candidates.append(SIMD3<Float>(center.x, 0, box.max.z + z))
        }
        let free = candidates.filter { point in
            bounds.allSatisfy { box in
                abs(point.x - box.center.x) >= (size.x + box.extents.x) / 2
                    || abs(point.z - box.center.z) >= (size.z + box.extents.z) / 2
            }
        }
        root.position = free.min {
            simd_distance_squared($0, center) < simd_distance_squared($1, center)
        } ?? center
        anchor.addChild(root)
    }

    static func arrange(_ pieces: [RoomPiece], on anchor: AnchorEntity) {
        let gap: Float = 0.22
        var backEdge: Float = 0
        for start in stride(from: 0, to: pieces.count, by: 3) {
            let row = pieces[start..<min(start + 3, pieces.count)]
            let depth = row.map { $0.size.z }.max() ?? 0
            let width = row.reduce(Float.zero) { $0 + max($1.size.x, 0.35) } + Float(row.count - 1) * gap
            var x = -width / 2
            let z = start == 0 ? 0 : backEdge - gap - depth / 2
            for piece in row {
                let slot = max(piece.size.x, 0.35)
                piece.root.transform = Transform()
                piece.root.position = SIMD3<Float>(x + slot / 2, 0, z)
                anchor.addChild(piece.root)
                x += slot + gap
            }
            backEdge = z - depth / 2
        }
    }
}
