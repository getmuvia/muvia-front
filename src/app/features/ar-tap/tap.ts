import {
  controls, finish, furniture, moveOnTap, movementTargets, room, type Control, type PieceId,
} from '@features/quick-look-lab/touch';

function padButton(path: string, { name, dx, dz, angle }: Control): string {
  const turn = name === 'Turn';
  const points = turn
    ? '(-0.08,0,-0.08), (-0.08,0,0.08), (0.08,0,0.08), (0.08,0,-0.08)'
    : '(0,0,-0.1), (-0.1,0,0.08), (0.1,0,0.08)';
  return `        def Mesh "${name}" (prepend apiSchemas = ["MaterialBindingAPI"])
        {
            double3 xformOp:translate = (${dx * 0.2}, 0, ${dz * 0.2})
            float xformOp:rotateY = ${angle}
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateY"]
            point3f[] points = [${points}]
            int[] faceVertexCounts = [${turn ? 4 : 3}]
            int[] faceVertexIndices = [${turn ? '0,1,2,3' : '0,1,2'}]
            uniform bool doubleSided = 1
            uniform token subdivisionScheme = "none"
            rel material:binding = <${path}/Finish>
        }`;
}

export function padButtons(id: PieceId, path: string): string {
  return [finish(id, path), ...controls.map(control => padButton(path, control))].join('\n');
}

export function padActions(id: PieceId, path: string): string {
  return controls.map(control => moveOnTap(id, `${path}/${control.name}`, control)).join('\n');
}

function piece(id: PieceId, x: number, separation: number, attached: boolean): string {
  const path = attached ? `/Room/${id}/Pad${id}` : `/Room/Pad${id}`;
  const transform = attached
    ? `        double3 xformOp:translate = (0, 1.2, ${separation / 2})
        float xformOp:rotateX = 65
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateX"]`
    : `        double3 xformOp:translate = (${x}, 0.01, ${separation * 0.8})
        uniform token[] xformOpOrder = ["xformOp:translate"]`;
  const panel = `    def Xform "Pad${id}"
    {
${transform}
${padButtons(id, path)}
    }`;
  const model = attached ? furniture(id, x, panel) : `${furniture(id, x)}\n${panel}`;
  return `${model}\n${padActions(id, path)}`;
}

export function tapLayer(separation: number, selection?: { metadata: string; content: string }): string {
  return room([
    movementTargets,
    piece('A', -separation / 2, separation, !!selection),
    piece('B', separation / 2, separation, !!selection),
    selection?.content ?? '',
  ].join('\n'), selection?.metadata);
}
