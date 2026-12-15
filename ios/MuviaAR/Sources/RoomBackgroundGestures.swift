import RealityKit
import UIKit
import simd

/// Extends the sole editable piece's controls to empty space in the camera view.
@MainActor
final class RoomBackgroundGestures: NSObject, UIGestureRecognizerDelegate {
    let piece: RoomPiece
    private weak var view: ARView?
    private weak var owner: RoomGestures?
    private var recognizers: [UIGestureRecognizer] = []
    private var dragOrigin: (point: CGPoint, height: Float)?

    init(view: ARView, piece: RoomPiece, owner: RoomGestures) {
        self.view = view
        self.piece = piece
        self.owner = owner
        super.init()
        let pan = UIPanGestureRecognizer(target: self, action: #selector(move(_:)))
        pan.maximumNumberOfTouches = 1
        recognizers = [
            pan,
            UIPinchGestureRecognizer(target: self, action: #selector(scale(_:))),
            UIRotationGestureRecognizer(target: self, action: #selector(rotate(_:)))
        ]
        for recognizer in recognizers {
            recognizer.delegate = self
            recognizer.cancelsTouchesInView = false
            view.addGestureRecognizer(recognizer)
        }
    }

    func detach() {
        owner = nil
        view = nil
        for recognizer in recognizers {
            recognizer.view?.removeGestureRecognizer(recognizer)
        }
        recognizers.removeAll()
    }

    func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        guard let view, !piece.isLocked else { return false }
        // A direct grab belongs to RealityKit for its entire duration.
        return recognizer.numberOfTouches > 0 || view.entity(at: touch.location(in: view)) !== piece.root
    }

    func gestureRecognizer(
        _ recognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool {
        guard recognizers.contains(where: { $0 === other }) else { return false }
        return (recognizer is UIRotationGestureRecognizer && other is UIPinchGestureRecognizer)
            || (recognizer is UIPinchGestureRecognizer && other is UIRotationGestureRecognizer)
    }

    @objc private func move(_ pan: UIPanGestureRecognizer) {
        guard let view, !piece.isLocked else { return }
        if pan.state == .began {
            owner?.highlight(piece)
            let base = piece.root.position(relativeTo: nil)
            guard let point = view.project(base) else { return }
            dragOrigin = (point, base.y)
        }
        guard pan.state == .began || pan.state == .changed else {
            dragOrigin = nil
            return
        }
        guard let origin = dragOrigin else { return }
        // Project the finger's displacement from the foot to avoid snapping to the finger.
        let delta = pan.translation(in: view)
        let point = CGPoint(x: origin.point.x + delta.x, y: origin.point.y + delta.y)
        guard let ray = view.ray(through: point), ray.direction.y < -0.01 else { return }
        let distance = (origin.height - ray.origin.y) / ray.direction.y
        guard distance > 0, distance < 15 else { return }
        piece.root.setPosition(ray.origin + ray.direction * distance, relativeTo: nil)
    }

    @objc private func scale(_ pinch: UIPinchGestureRecognizer) {
        guard let owner, !piece.isLocked else { return }
        let root = piece.root
        if pinch.state == .began { owner.highlight(piece) }
        let finished = pinch.state != .began && pinch.state != .changed
        if !finished {
            let factor = root.scale.x * Float(pinch.scale)
            if factor.isFinite, factor > 0 {
                root.scale = SIMD3<Float>(repeating: factor)
            }
            pinch.scale = 1
        }
        owner.showScale(of: root, finished: finished)
    }

    @objc private func rotate(_ twist: UIRotationGestureRecognizer) {
        guard let owner, !piece.isLocked else { return }
        if twist.state == .began { owner.highlight(piece) }
        guard twist.state == .began || twist.state == .changed else { return }
        let turn = simd_quatf(angle: -Float(twist.rotation), axis: SIMD3<Float>(0, 1, 0))
        piece.root.orientation = turn * piece.root.orientation
        twist.rotation = 0
    }
}
