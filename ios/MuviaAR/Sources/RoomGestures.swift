import Combine
import RealityKit
import UIKit

/// Native transforms stay attached only to editable furniture.
@MainActor
final class RoomGestures: NSObject, ObservableObject {
    @Published private(set) var selectedTitle: String?
    @Published private(set) var scalePercent: Int?

    private weak var view: ARView?
    private struct Target {
        let piece: RoomPiece
        var gestures: [UIGestureRecognizer]
    }

    @Published private var targets: [Target] = []
    var visiblePieces: [RoomPiece] { targets.map(\.piece) }
    var editableCount: Int { targets.filter { !$0.piece.isLocked }.count }

    private var background: RoomBackgroundGestures?
    private var taps: [UIGestureRecognizer] = []
    private var selected: RoomPiece?
    private var hideScale: Task<Void, Never>?

    func attach(to view: ARView) {
        self.view = view
        let tap = UITapGestureRecognizer(target: self, action: #selector(highlightTap(_:)))
        let doubleTap = UITapGestureRecognizer(target: self, action: #selector(resetScale(_:)))
        doubleTap.numberOfTapsRequired = 2
        tap.require(toFail: doubleTap)
        let hold = UILongPressGestureRecognizer(target: self, action: #selector(lockOnHold(_:)))
        hold.minimumPressDuration = 1
        taps = [tap, doubleTap, hold]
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
        guard view != nil, !targets.contains(where: { $0.piece.root === piece.root }) else { return }
        let gestures = piece.isLocked ? [] : nativeGestures(for: piece)
        targets.append(Target(piece: piece, gestures: gestures))
        updateBackgroundGestures()
    }

    private func nativeGestures(for piece: RoomPiece) -> [UIGestureRecognizer] {
        guard let view else { return [] }
        let gestures = view.installGestures([.translation, .rotation, .scale], for: piece.root)
        for gesture in gestures {
            gesture.addTarget(self, action: #selector(gestureChanged(_:)))
        }
        return gestures.map { $0 as UIGestureRecognizer }
    }

    func remove(_ piece: RoomPiece) {
        guard let index = targets.firstIndex(where: { $0.piece.root === piece.root }) else { return }
        if selected?.root === piece.root { highlight(nil) }
        let target = targets.remove(at: index)
        for gesture in target.gestures {
            gesture.view?.removeGestureRecognizer(gesture)
        }
        piece.root.removeFromParent()
        updateBackgroundGestures()
    }

    func removeAll() {
        for piece in visiblePieces { remove(piece) }
    }

    func toggleLock(_ piece: RoomPiece) {
        setLocked(!piece.isLocked, on: [piece])
    }

    func toggleAllLocks() {
        setLocked(editableCount > 0, on: visiblePieces)
    }

    private func setLocked(_ locked: Bool, on pieces: [RoomPiece]) {
        for piece in pieces where piece.isLocked != locked {
            guard let index = targets.firstIndex(where: { $0.piece.root === piece.root }) else { continue }
            if locked {
                if selected?.root === piece.root { highlight(nil) }
                let transform = piece.root.transform
                for gesture in targets[index].gestures {
                    gesture.view?.removeGestureRecognizer(gesture)
                }
                piece.root.transform = transform
            }
            piece.setLocked(locked)
            targets[index].gestures = locked ? [] : nativeGestures(for: piece)
        }
        updateBackgroundGestures()
        if !locked, pieces.count == 1 { highlight(pieces.first) }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    private func updateBackgroundGestures() {
        let editable = visiblePieces.filter { !$0.isLocked }
        let sole = editable.count == 1 ? editable.first : nil
        guard background?.piece.root !== sole?.root else { return }
        background?.detach()
        background = nil
        if let sole, let view {
            background = RoomBackgroundGestures(view: view, piece: sole, owner: self)
            highlight(sole)
        }
    }

    func highlight(_ piece: RoomPiece?) {
        guard piece?.isLocked != true, selected?.root !== piece?.root else { return }
        hideScale?.cancel()
        scalePercent = nil
        selected?.marker.isEnabled = false
        selected = piece
        selectedTitle = piece?.title
        piece?.marker.isEnabled = true
    }

    private func hitPiece(_ recognizer: UIGestureRecognizer) -> RoomPiece? {
        guard let view, let entity = view.entity(at: recognizer.location(in: view)) else { return nil }
        return targets.first { !$0.piece.isLocked && $0.piece.root === entity }?.piece
    }

    @objc private func lockOnHold(_ hold: UILongPressGestureRecognizer) {
        guard hold.state == .began, let piece = hitPiece(hold) else { return }
        setLocked(true, on: [piece])
    }

    @objc private func highlightTap(_ tap: UITapGestureRecognizer) {
        highlight(hitPiece(tap) ?? background?.piece)
    }

    @objc private func resetScale(_ tap: UITapGestureRecognizer) {
        guard let piece = hitPiece(tap) ?? background?.piece else { return }
        highlight(piece)
        // The asset's authored scale lives below this unit-scale gesture root.
        piece.root.scale = SIMD3<Float>(repeating: 1)
        showScale(of: piece.root, finished: true)
    }

    @objc private func gestureChanged(_ sender: UIGestureRecognizer) {
        guard let gesture = sender as? any EntityGestureRecognizer,
              let root = gesture.entity as? ModelEntity,
              let target = targets.first(where: { $0.piece.root === root && !$0.piece.isLocked }) else { return }
        if sender.state == .began { highlight(target.piece) }
        guard sender is EntityScaleGestureRecognizer else { return }
        let finished = sender.state != .began && sender.state != .changed
        // Read the applied scale after RealityKit's own target has handled this event.
        Task { @MainActor [weak self, weak root] in
            guard let self, let root, self.selected?.root === root else { return }
            self.showScale(of: root, finished: finished)
        }
    }

    func showScale(of root: ModelEntity, finished: Bool) {
        guard selected?.root === root else { return }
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
