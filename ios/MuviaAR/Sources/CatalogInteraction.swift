import ARKit
import Combine
import RealityKit
import UIKit
import simd

/// One set of gestures per room. A gesture keeps its target until the fingers lift.
@MainActor
final class CatalogInteraction: NSObject, ObservableObject, UIGestureRecognizerDelegate {
    @Published private(set) var placed = false
    @Published private(set) var selected: Int?
    @Published private(set) var locked = false
    @Published private(set) var missedFloor = false

    let titles: [String]
    private weak var view: ARView?
    private let pieces: [CatalogPiece]
    private var anchor: AnchorEntity?
    private var recognizers: [UIGestureRecognizer] = []
    private var drag: (root: ModelEntity, base: CGPoint, height: Float)?
    private var transforming: ModelEntity?
    private var activeTransforms = Set<ObjectIdentifier>()

    init(view: ARView, pieces: [CatalogPiece], titles: [String]) {
        self.view = view
        self.pieces = pieces
        self.titles = titles
        super.init()
        let pan = UIPanGestureRecognizer(target: self, action: #selector(movePiece(_:)))
        pan.maximumNumberOfTouches = 1
        recognizers = [
            UITapGestureRecognizer(target: self, action: #selector(tap(_:))),
            pan,
            UIPinchGestureRecognizer(target: self, action: #selector(transformPiece(_:))),
            UIRotationGestureRecognizer(target: self, action: #selector(transformPiece(_:)))
        ]
        for recognizer in recognizers {
            recognizer.delegate = self
            view.addGestureRecognizer(recognizer)
        }
    }

    func detach() {
        for recognizer in recognizers {
            recognizer.view?.removeGestureRecognizer(recognizer)
        }
        if let anchor { view?.scene.removeAnchor(anchor) }
    }

    func lock(_ index: Int?) {
        guard drag == nil, activeTransforms.isEmpty else { return }
        locked = index != nil
        select(index)
    }

    private func select(_ index: Int?) {
        guard selected != index else { return }
        if let selected { pieces[selected].marker.isEnabled = false }
        selected = index
        if let index { pieces[index].marker.isEnabled = true }
    }

    private func target(at point: CGPoint, cycle: Bool = false) -> ModelEntity? {
        if !locked {
            let hits = view?.hitTest(point, query: .all, mask: .all) ?? []
            var candidates: [Int] = []
            for hit in hits.sorted(by: { $0.distance < $1.distance }) {
                if let index = pieces.firstIndex(where: { $0.root === hit.entity }),
                   !candidates.contains(index) {
                    candidates.append(index)
                }
            }
            // Repeated taps reach overlapping pieces. A subsequent drag keeps that choice.
            if let selected, let current = candidates.firstIndex(of: selected) {
                if cycle { select(candidates[(current + 1) % candidates.count]) }
            } else {
                select(candidates.first)
            }
        }
        guard let selected else { return nil }
        return pieces[selected].root
    }

    private func floorHit(at point: CGPoint, in view: ARView) -> ARRaycastResult? {
        guard let hit = view.raycast(from: point, allowing: .existingPlaneGeometry,
                                     alignment: .horizontal).first,
              hit.worldTransform.columns.3.y < view.cameraTransform.translation.y else { return nil }
        if let plane = hit.anchor as? ARPlaneAnchor {
            switch plane.classification {
            case .floor, .none: break
            default: return nil
            }
        }
        return hit
    }

    @objc private func tap(_ gesture: UITapGestureRecognizer) {
        guard let view else { return }
        let point = gesture.location(in: view)
        if !placed {
            guard let floor = floorHit(at: point, in: view) else {
                missedFloor = true
                return
            }
            let hit = floor.worldTransform.columns.3
            let origin = SIMD3<Float>(hit.x, hit.y, hit.z)
            let towardsCamera = view.cameraTransform.translation - origin
            let yaw = atan2(towardsCamera.x, towardsCamera.z)
            var transform = simd_float4x4(simd_quatf(angle: yaw, axis: SIMD3<Float>(0, 1, 0)))
            transform.columns.3 = hit
            let floorAnchor = AnchorEntity(world: transform)
            CatalogPiece.arrange(pieces, on: floorAnchor)
            view.scene.addAnchor(floorAnchor)
            anchor = floorAnchor
            placed = true
        } else if locked, let selected {
            // Also recover a piece that is completely hidden or outside the camera frame.
            let root = pieces[selected].root
            let height = root.position(relativeTo: nil).y
            if let position = floorPoint(point, height: height) {
                root.setPosition(position, relativeTo: nil)
            }
        } else {
            _ = target(at: point, cycle: true)
        }
    }

    private func floorPoint(_ point: CGPoint, height: Float) -> SIMD3<Float>? {
        guard let ray = view?.ray(through: point), ray.direction.y < -0.01 else { return nil }
        let distance = (height - ray.origin.y) / ray.direction.y
        guard distance > 0, distance < 15 else { return nil }
        return ray.origin + ray.direction * distance
    }

    @objc private func movePiece(_ pan: UIPanGestureRecognizer) {
        guard placed, let view else { return }
        let delta = pan.translation(in: view)
        if pan.state == .began {
            let point = pan.location(in: view)
            let start = CGPoint(x: point.x - delta.x, y: point.y - delta.y)
            guard let root = target(at: start) else { return }
            // Move the projected foot by the finger's delta, even when grabbing a tall cabinet.
            let origin = root.position(relativeTo: nil)
            guard let base = view.project(origin) else { return }
            drag = (root, base, origin.y)
        }
        guard pan.state == .began || pan.state == .changed else {
            drag = nil
            return
        }
        guard let drag else { return }
        let point = CGPoint(x: drag.base.x + delta.x, y: drag.base.y + delta.y)
        if let position = floorPoint(point, height: drag.height) {
            drag.root.setPosition(position, relativeTo: nil)
        }
    }

    @objc private func transformPiece(_ gesture: UIGestureRecognizer) {
        guard placed, let view else { return }
        let id = ObjectIdentifier(gesture)
        if gesture.state == .began {
            if activeTransforms.isEmpty {
                transforming = target(at: gesture.location(in: view))
            }
            activeTransforms.insert(id)
        }
        guard gesture.state == .began || gesture.state == .changed else {
            activeTransforms.remove(id)
            if activeTransforms.isEmpty { transforming = nil }
            return
        }
        guard let root = transforming else { return }
        if let pinch = gesture as? UIPinchGestureRecognizer {
            let scale = min(max(root.scale.x * Float(pinch.scale), 0.1), 4)
            root.scale = SIMD3<Float>(repeating: scale)
            pinch.scale = 1
        } else if let twist = gesture as? UIRotationGestureRecognizer {
            let turn = simd_quatf(angle: -Float(twist.rotation), axis: SIMD3<Float>(0, 1, 0))
            root.orientation = turn * root.orientation
            twist.rotation = 0
        }
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool {
        (gestureRecognizer is UIPinchGestureRecognizer && other is UIRotationGestureRecognizer)
            || (gestureRecognizer is UIRotationGestureRecognizer && other is UIPinchGestureRecognizer)
    }
}
