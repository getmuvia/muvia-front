import RealityKit
import UIKit

@MainActor
enum DemoFurnitureFactory {
    static func makeDemoSet(count: Int) -> [ModelEntity] {
        var pieces: [ModelEntity] = []
        for index in 0..<max(count, 2) {
            switch index % 3 {
            case 0:
                pieces.append(makeTable())
            case 1:
                pieces.append(
                    makeChair(color: UIColor(red: 0.09, green: 0.76, blue: 0.46, alpha: 1.0))
                )
            default:
                pieces.append(
                    makeChair(color: UIColor(red: 0.13, green: 0.17, blue: 0.16, alpha: 1.0))
                )
            }
        }
        return pieces
    }

    private static func wrapInteractivePiece(_ content: Entity) -> ModelEntity {
        let rawBounds = content.visualBounds(relativeTo: nil)
        content.position = SIMD3<Float>(
            -rawBounds.center.x,
            -rawBounds.min.y,
            -rawBounds.center.z
        )

        let container = ModelEntity()
        container.addChild(content)

        let alignedBounds = container.visualBounds(relativeTo: container)
        let extents = SIMD3<Float>(
            max(alignedBounds.extents.x, 0.16),
            max(alignedBounds.extents.y, 0.16),
            max(alignedBounds.extents.z, 0.16)
        )
        let boxShape = ShapeResource
            .generateBox(size: extents)
            .offsetBy(translation: alignedBounds.center)
        container.collision = CollisionComponent(shapes: [boxShape])
        return container
    }

    private static func makeTable() -> ModelEntity {
        let root = Entity()
        let material = SimpleMaterial(
            color: UIColor(red: 0.69, green: 0.73, blue: 0.70, alpha: 1.0),
            roughness: 0.55,
            isMetallic: false
        )

        let top = ModelEntity(
            mesh: .generateBox(width: 0.90, height: 0.05, depth: 0.64, cornerRadius: 0.01),
            materials: [material]
        )
        top.position = SIMD3<Float>(0, 0.715, 0)
        root.addChild(top)

        let legMesh = MeshResource.generateBox(width: 0.06, height: 0.69, depth: 0.06)
        for x: Float in [-0.37, 0.37] {
            for z: Float in [-0.24, 0.24] {
                let leg = ModelEntity(mesh: legMesh, materials: [material])
                leg.position = SIMD3<Float>(x, 0.345, z)
                root.addChild(leg)
            }
        }
        return wrapInteractivePiece(root)
    }

    private static func makeChair(color: UIColor) -> ModelEntity {
        let root = Entity()
        let material = SimpleMaterial(color: color, roughness: 0.5, isMetallic: false)

        let seat = ModelEntity(
            mesh: .generateBox(width: 0.46, height: 0.05, depth: 0.46, cornerRadius: 0.01),
            materials: [material]
        )
        seat.position = SIMD3<Float>(0, 0.435, 0)
        root.addChild(seat)

        let back = ModelEntity(
            mesh: .generateBox(width: 0.46, height: 0.40, depth: 0.05, cornerRadius: 0.01),
            materials: [material]
        )
        back.position = SIMD3<Float>(0, 0.66, -0.205)
        root.addChild(back)

        let legMesh = MeshResource.generateBox(width: 0.05, height: 0.41, depth: 0.05)
        for x: Float in [-0.195, 0.195] {
            for z: Float in [-0.195, 0.195] {
                let leg = ModelEntity(mesh: legMesh, materials: [material])
                leg.position = SIMD3<Float>(x, 0.205, z)
                root.addChild(leg)
            }
        }
        return wrapInteractivePiece(root)
    }
}
