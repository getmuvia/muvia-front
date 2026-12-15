export interface Placement {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export type Layout = readonly [Placement, Placement];
export const LIMIT = 2;

export function defaultLayout(separation: number): Layout {
  return [
    { x: -separation / 2, z: 0, yaw: 0 },
    { x: separation / 2, z: 0, yaw: 0 },
  ];
}

function furniture(id: 'A' | 'B', { x, z, yaw }: Placement): string {
  return `    def Xform "${id}"
    {
        double3 xformOp:translate = (${x}, 0, ${z})
        float xformOp:rotateY = ${yaw}
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateY"]
        def "Model" (prepend references = @${id}.usdz@) {}
    }`;
}

export function layoutLayer(layout: Layout): string {
  return `#usda 1.0
(
    defaultPrim = "Room"
    upAxis = "Y"
    metersPerUnit = 1
)
def Xform "Room"
{
${furniture('A', layout[0])}
${furniture('B', layout[1])}
}
`;
}
