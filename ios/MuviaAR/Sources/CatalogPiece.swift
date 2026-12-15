import Foundation
import RealityKit
import UIKit
import simd

/// A catalog asset keeps its authored transform under a floor-centered gesture target.
@MainActor
struct CatalogPiece {
    let root = ModelEntity()
    let marker = Entity()
    let size: SIMD3<Float>

    init(content: Entity) throws {
        let pivot = Entity()
        pivot.addChild(content)
        var boxes: [BoundingBox] = []
        Self.collectMeshes(in: content, relativeTo: pivot, into: &boxes)
        guard var bounds = boxes.first else { throw URLError(.cannotDecodeContentData) }
        for box in boxes.dropFirst() {
            bounds = bounds.union(box)
        }

        size = bounds.extents
        pivot.position = -SIMD3<Float>(bounds.center.x, bounds.min.y, bounds.center.z)
        root.addChild(pivot)

        // Bound the cost of assets exported with hundreds of separate parts.
        let targets = boxes.count <= 64 ? boxes : [bounds]
        let shapes = targets.map { box in
            ShapeResource.generateBox(size: simd_max(box.extents, SIMD3<Float>(repeating: 0.02)))
                .offsetBy(translation: box.center + pivot.position)
        }
        root.collision = CollisionComponent(shapes: shapes)
        addSelectionMarker()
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

    private static func collectMeshes(in node: Entity, relativeTo pivot: Entity, into boxes: inout [BoundingBox]) {
        node.components.remove(CollisionComponent.self)
        node.components.remove(PhysicsBodyComponent.self)
        node.components.remove(PhysicsMotionComponent.self)
        guard node.isEnabled else { return }

        // Cameras and lights in a USDZ are not part of the furniture's touch area.
        if node.components[ModelComponent.self] != nil {
            let box = node.visualBounds(recursive: false, relativeTo: pivot)
            let extent = box.extents
            if extent.x.isFinite, extent.y.isFinite, extent.z.isFinite,
               extent.x >= 0, extent.y >= 0, extent.z >= 0, simd_length_squared(extent) > 0 {
                boxes.append(box)
            }
        }
        for child in node.children {
            collectMeshes(in: child, relativeTo: pivot, into: &boxes)
        }
    }

    static func arrange(_ pieces: [CatalogPiece], on anchor: AnchorEntity) {
        let gap: Float = 0.22
        var backEdge: Float = 0
        for start in stride(from: 0, to: pieces.count, by: 3) {
            let row = pieces[start..<min(start + 3, pieces.count)]
            let depth = row.map { $0.size.z }.max() ?? 0
            let width = row.reduce(Float.zero) { $0 + $1.size.x } + Float(row.count - 1) * gap
            var x = -width / 2
            let z = start == 0 ? 0 : backEdge - gap - depth / 2
            for piece in row {
                piece.root.position = SIMD3<Float>(x + piece.size.x / 2, 0, z)
                anchor.addChild(piece.root)
                x += piece.size.x + gap
            }
            backEdge = z - depth / 2
        }
    }
}
