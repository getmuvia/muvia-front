import {
  controls, finish, furniture, modelPath, moveOnTap, movementTargets, room, type PieceId,
} from '@features/quick-look-lab/touch';

// A 76-degree arc leaves space between the four touch targets.
function arcGeometry(radius: number): string {
  const points: string[] = [];
  const indices: number[] = [];
  const segments = 12;
  const halfAngle = 38 * Math.PI / 180;
  for (let i = 0; i <= segments; i++) {
    const angle = (2 * i / segments - 1) * halfAngle;
    for (const r of [radius - 0.08, radius]) {
      points.push(`(${(r * Math.sin(angle)).toFixed(4)},0,${(-r * Math.cos(angle)).toFixed(4)})`);
    }
    if (i < segments) {
      const start = i * 2;
      indices.push(start, start + 2, start + 3, start + 1);
    }
  }
  return `point3f[] points = [${points.join(',')}]
                int[] faceVertexCounts = [${Array(segments).fill(4).join(',')}]
                int[] faceVertexIndices = [${indices.join(',')}]
                uniform bool doubleSided = 1
                uniform token subdivisionScheme = "none"`;
}

function ringPiece(id: PieceId, x: number, demo: boolean): string {
  const path = `/Room/${id}/Ring`;
  const radius = demo ? (id === 'A' ? 0.66 : 0.42) : 0.82;
  const geometry = arcGeometry(radius);
  const arcs = controls.filter(control => control.name !== 'Turn').map(({ name, angle }) => `
            def Mesh "${name}" (prepend apiSchemas = ["MaterialBindingAPI"])
            {
                float xformOp:rotateY = ${angle}
                uniform token[] xformOpOrder = ["xformOp:rotateY"]
                ${geometry}
                rel material:binding = <${path}/Finish>
            }`);
  const ring = `        def Xform "Ring"
        {
            double3 xformOp:translate = (0, 0.01, 0)
            uniform token[] xformOpOrder = ["xformOp:translate"]
${finish(id, path)}${arcs.join('')}
        }`;
  const actions = controls.map(control => {
    const trigger = control.name === 'Turn' ? modelPath(id, demo) : `${path}/${control.name}`;
    return moveOnTap(id, trigger, control);
  });
  return [furniture(id, x, ring), ...actions].join('\n');
}

export function ringsLayer(demo: boolean): string {
  const offset = demo ? 0.6 : 0.9;
  return room([
    movementTargets,
    ringPiece('A', -offset, demo),
    ringPiece('B', offset, demo),
  ].join('\n'));
}
