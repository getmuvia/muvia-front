import {
  directions, furniture, modelPath, onTap, room, type DirectionLabels, type PieceId,
} from '@features/quick-look-lab/touch';

function directPiece(id: PieceId, x: number, demo: boolean): string {
  const action = onTap(`Tap${id}`, modelPath(id, demo), {
    name: 'Move', object: `/Room/${id}`, target: '/Room/TapOffset',
  });
  return `${furniture(id, x)}\n${action}`;
}

// Keep both triggers bound when the user changes the operation in Quick Look.
export function directLayer(separation: number, demo: boolean, labels: DirectionLabels & { turn: string }): string {
  return room([
    directPiece('A', -separation / 2, demo),
    directPiece('B', separation / 2, demo),
    directions(labels, labels.turn),
  ].join('\n'), ` (
    variants = {
        string ${labels.direction} = "${labels.forward}"
    }
    prepend variantSets = ["${labels.direction}"]
)`);
}
