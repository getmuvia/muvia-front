import { packUsdz } from './usdz-package';

type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

// Corners are numbered with X varying fastest, then Y, then Z.
const faces = [
  [[0, 4, 6, 2], '(-1,0,0)'],
  [[1, 3, 7, 5], '(1,0,0)'],
  [[0, 1, 5, 4], '(0,-1,0)'],
  [[2, 6, 7, 3], '(0,1,0)'],
  [[0, 2, 3, 1], '(0,0,-1)'],
  [[4, 5, 7, 6], '(0,0,1)'],
] as const;

function furniture(name: string, color: readonly [number, number, number], boxes: readonly Box[]) {
  const points: string[] = [];
  const indices: number[] = [];
  const normals: string[] = [];

  for (const [xMin, yMin, zMin, xMax, yMax, zMax] of boxes) {
    const offset = points.length;
    for (const z of [zMin, zMax]) {
      for (const y of [yMin, yMax]) {
        for (const x of [xMin, xMax]) {
          points.push(`(${x},${y},${z})`);
        }
      }
    }
    for (const [corners, normal] of faces) {
      indices.push(...corners.map((corner) => offset + corner));
      normals.push(normal);
    }
  }

  return packUsdz(`#usda 1.0
(
    defaultPrim = "${name}"
    metersPerUnit = 1
    upAxis = "Y"
)
def Xform "${name}"
{
    def Mesh "Frame" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        point3f[] points = [${points.join(',')}]
        int[] faceVertexCounts = [${normals.map(() => 4).join(',')}]
        int[] faceVertexIndices = [${indices.join(',')}]
        normal3f[] normals = [${normals.join(',')}] (
            interpolation = "uniform"
        )
        uniform token subdivisionScheme = "none"
        rel material:binding = </${name}/Finish>
    }
    def Material "Finish"
    {
        token outputs:surface.connect = </${name}/Finish/Surface.outputs:surface>
        def Shader "Surface"
        {
            uniform token info:id = "UsdPreviewSurface"
            color3f inputs:diffuseColor = (${color.join(',')})
            float inputs:roughness = 0.55
            token outputs:surface
        }
    }
}
`);
}

export function demoModels(): readonly [Uint8Array, Uint8Array] {
  const table = furniture('Table', [0.694, 0.73, 0.701], [
    [-0.45, 0.69, -0.32, 0.45, 0.74, 0.32],
    [-0.4, 0, -0.27, -0.34, 0.69, -0.21],
    [0.34, 0, -0.27, 0.4, 0.69, -0.21],
    [-0.4, 0, 0.21, -0.34, 0.69, 0.27],
    [0.34, 0, 0.21, 0.4, 0.69, 0.27],
  ]);
  const chair = furniture('Chair', [0.091, 0.761, 0.456], [
    [-0.23, 0.41, -0.23, 0.23, 0.46, 0.23],
    [-0.22, 0, -0.22, -0.17, 0.41, -0.17],
    [0.17, 0, -0.22, 0.22, 0.41, -0.17],
    [-0.22, 0, 0.17, -0.17, 0.41, 0.22],
    [0.17, 0, 0.17, 0.22, 0.41, 0.22],
    [-0.22, 0.46, -0.22, -0.17, 0.68, -0.17],
    [0.17, 0.46, -0.22, 0.22, 0.68, -0.17],
    [-0.23, 0.68, -0.22, 0.23, 0.86, -0.17],
  ]);
  return [table, chair];
}
