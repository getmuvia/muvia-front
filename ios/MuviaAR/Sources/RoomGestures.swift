import Combine
import RealityKit
import UIKit

/// Observe native gestures for feedback without taking over RealityKit's transforms.
@MainActor
final class RoomGestures: NSObject, ObservableObject {
    @Published private(set) var selectedTitle: String?
    @Published private(set) var scalePercent: Int?

    private weak var view: ARView?
    private var taps: [UITapGestureRecognizer] = []
    private var targets: [ObjectIdentifier: (piece: RoomPiece, gestures: [UIGestureRecognizer])] = [:]
    private var selected: RoomPiece?
    private var hideScale: Task<Void, Never>?

    func attach(to view: ARView) {
        self.view = view
        let tap = UITapGestureRecognizer(target: self, action: #selector(highlightTap(_:)))
        let doubleTap = UITapGestureRecognizer(target: self, action: #selector(resetScale(_:)))
        doubleTap.numberOfTapsRequired = 2
        tap.require(toFail: doubleTap)
        taps = [tap, doubleTap]
        for recognizer in taps {
            recognizer.cancelsTouchesInView = false
            view.addGestureRecognizer(recognizer)
        }
    }

    func detach() {
        removeAll()
        for tap in taps { tap.view?.removeGestureRecognizer(tap) }
        taps.removeAll()
        view = nil
    }

    func install(for piece: RoomPiece) {
        let id = ObjectIdentifier(piece.root)
        guard let view, targets[id] == nil else { return }
        let gestures = view.installGestures([.translation, .rotation, .scale], for: piece.root)
        for gesture in gestures {
            gesture.addTarget(self, action: #selector(gestureChanged(_:)))
        }
        targets[id] = (piece, gestures.map { $0 as UIGestureRecognizer })
    }

    func remove(_ piece: RoomPiece) {
        if selected?.root === piece.root { highlight(nil) }
        let target = targets.removeValue(forKey: ObjectIdentifier(piece.root))
        for gesture in target?.gestures ?? [] {
            gesture.view?.removeGestureRecognizer(gesture)
        }
        piece.root.removeFromParent()
    }

    func removeAll() {
        let pieces = targets.values.map { $0.piece }
        for piece in pieces { remove(piece) }
    }

    func highlight(_ piece: RoomPiece?) {
        guard selected?.root !== piece?.root else { return }
        hideScale?.cancel()
        scalePercent = nil
        selected?.marker.isEnabled = false
        selected = piece
        selectedTitle = piece?.title
        piece?.marker.isEnabled = true
    }

    private func piece(at tap: UITapGestureRecognizer) -> RoomPiece? {
        guard let view, let entity = view.entity(at: tap.location(in: view)) else { return nil }
        return targets[ObjectIdentifier(entity)]?.piece
    }

    @objc private func highlightTap(_ tap: UITapGestureRecognizer) {
        highlight(piece(at: tap))
    }

    @objc private func resetScale(_ tap: UITapGestureRecognizer) {
        guard let piece = piece(at: tap) else { return }
        highlight(piece)
        // The asset's authored scale lives below this unit-scale gesture root.
        piece.root.scale = SIMD3<Float>(repeating: 1)
        showScale(of: piece.root, finished: true)
    }

    @objc private func gestureChanged(_ sender: UIGestureRecognizer) {
        guard let gesture = sender as? any EntityGestureRecognizer,
              let root = gesture.entity as? ModelEntity,
              let target = targets[ObjectIdentifier(root)] else { return }
        if sender.state == .began { highlight(target.piece) }
        guard sender is EntityScaleGestureRecognizer else { return }
        let finished = sender.state != .began && sender.state != .changed
        // Read the applied scale after RealityKit's own target has handled this event.
        Task { @MainActor [weak self, weak root] in
            guard let self, let root, self.selected?.root === root else { return }
            self.showScale(of: root, finished: finished)
        }
    }

    private func showScale(of root: ModelEntity, finished: Bool) {
        hideScale?.cancel()
        let percent = (root.scale.x * 100).rounded()
        guard let value = Int(exactly: percent) else { return }
        if scalePercent != value { scalePercent = value }
        if finished {
            hideScale = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 900_000_000)
                guard !Task.isCancelled else { return }
                self?.scalePercent = nil
            }
        }
    }
}
