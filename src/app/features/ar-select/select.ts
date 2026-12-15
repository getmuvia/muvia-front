import {
  furniture, modelPath, movementTargets, onTap, room, type PieceId,
} from '@features/quick-look-lab/touch';
import { padActions, padButtons } from '@features/ar-tap/tap';

// Keep a non-zero scale so Quick Look can still animate the collapsed mesh.
function scale(value: number): string {
  return `float3 xformOp:scale = (${value}, ${value}, ${value})
            uniform token[] xformOpOrder = ["xformOp:scale"]`;
}

function closeButton(path: string): string {
  return `        def Mesh "Close" (prepend apiSchemas = ["MaterialBindingAPI"])
        {
            double3 xformOp:translate = (0.25, 0, -0.25)
            float xformOp:rotateY = 45
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateY"]
            point3f[] points = [
                (-0.025,0,-0.1), (-0.025,0,0.1), (0.025,0,0.1), (0.025,0,-0.1),
                (-0.1,0,-0.025), (-0.1,0,0.025), (-0.025,0,0.025), (-0.025,0,-0.025),
                (0.025,0,-0.025), (0.025,0,0.025), (0.1,0,0.025), (0.1,0,-0.025)
            ]
            int[] faceVertexCounts = [4, 4, 4]
            int[] faceVertexIndices = [0,1,2,3,4,5,6,7,8,9,10,11]
            uniform bool doubleSided = 1
            uniform token subdivisionScheme = "none"
            rel material:binding = <${path}/Finish>
        }`;
}

function panel(id: PieceId, demo: boolean): string {
  const path = `/Room/${id}/Mount/Pad`;
  return `        def Xform "Mount"
        {
            double3 xformOp:translate = ${demo ? '(0, 1.16, 0)' : '(0, 1.2, 0.8)'}
            float xformOp:rotateX = 65
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateX"]
            def Xform "Collapsed"
            {
                ${scale(0.001)}
            }
            def Xform "Expanded"
            {
                ${scale(0.68)}
            }
            def Xform "Pad"
            {
                ${scale(0.001)}
${padButtons(id, path)}
${closeButton(path)}
            }
        }`;
}

function resize(id: PieceId, state: 'Expanded' | 'Collapsed') {
  const mount = `/Room/${id}/Mount`;
  return { name: state, object: `${mount}/Pad`, target: `${mount}/${state}`, absolute: true };
}

function selectablePiece(id: PieceId, x: number, demo: boolean): string {
  const other = id === 'A' ? 'B' : 'A';
  const path = `/Room/${id}/Mount/Pad`;
  return [
    furniture(id, x, panel(id, demo)),
    onTap(`Select${id}`, modelPath(id, demo), resize(id, 'Expanded'), resize(other, 'Collapsed')),
    onTap(`Close${id}`, `${path}/Close`, resize(id, 'Collapsed')),
    padActions(id, path),
  ].join('\n');
}

export function selectLayer(separation: number, demo: boolean): string {
  return room([
    movementTargets,
    selectablePiece('A', -separation / 2, demo),
    selectablePiece('B', separation / 2, demo),
  ].join('\n'));
}
