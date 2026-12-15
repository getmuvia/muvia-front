// Directions use room axes. Rotation is applied on a child of the translation node.
export const controls = [
  { name: 'Left', dx: -1, dz: 0, angle: 90 },
  { name: 'Right', dx: 1, dz: 0, angle: -90 },
  { name: 'Back', dx: 0, dz: -1, angle: 0 },
  { name: 'Forward', dx: 0, dz: 1, angle: 180 },
  { name: 'Turn', dx: 0, dz: 0, angle: 0 },
] as const;

export type Control = typeof controls[number];
export type PieceId = 'A' | 'B';

export interface DirectionLabels {
  readonly direction: string;
  readonly left: string;
  readonly right: string;
  readonly forward: string;
  readonly back: string;
}

export function directions(labels: DirectionLabels, turn?: string): string {
  const options = {
    Left: labels.left, Right: labels.right, Forward: labels.forward, Back: labels.back, Turn: turn,
  };
  const variants = controls.filter(control => options[control.name]).map(control => `
        "${options[control.name]}" {
            over "TapOffset" {
                ${step(control)}
            }
        }`);
  return `    def Xform "TapOffset" {}
    variantSet "${labels.direction}" = {${variants.join('')}
    }`;
}

function step({ name, dx, dz }: Control): string {
  const turn = name === 'Turn';
  const op = turn ? 'rotateY' : 'translate';
  const value = turn ? '15' : `(${dx * 0.2}, 0, ${dz * 0.2})`;
  return `${turn ? 'float' : 'double3'} xformOp:${op} = ${value}
        uniform token[] xformOpOrder = ["xformOp:${op}"]`;
}

export const movementTargets = controls.map(control => `    def Xform "Step${control.name}"
    {
        ${step(control)}
    }`).join('\n');

export function room(content: string, metadata = ''): string {
  return `#usda 1.0
(
    defaultPrim = "Room"
    upAxis = "Y"
    metersPerUnit = 1
)
def Xform "Room"${metadata}
{
${content}
}
`;
}

export function modelPath(id: PieceId, demo: boolean): string {
  return `/Room/${id}/Heading/Model${demo ? '/Frame' : ''}`;
}

interface Transform {
  readonly name: string;
  readonly object: string;
  readonly target: string;
  readonly absolute?: boolean;
}

export function onTap(name: string, trigger: string, ...actions: Transform[]): string {
  return `    def Preliminary_Behavior "${name}"
    {
        rel triggers = [<Tap>]
        rel actions = [${actions.map(action => `<${action.name}>`).join(', ')}]
        def Preliminary_Trigger "Tap"
        {
            uniform token info:id = "TapGesture"
            rel affectedObjects = [<${trigger}>]
        }
${actions.map(action => `        def Preliminary_Action "${action.name}"
        {
            uniform token info:id = "Transform"
            uniform token type = "${action.absolute ? 'absolute' : 'relative'}"
            uniform double duration = ${action.absolute ? 0.12 : 0.2}
            uniform token easeType = "inout"
            rel affectedObjects = [<${action.object}>]
            rel xformTarget = <${action.target}>
        }`).join('\n')}
    }`;
}

export function moveOnTap(id: PieceId, trigger: string, { name }: Control): string {
  return onTap(`${id}${name}`, trigger, {
    name: 'Move',
    object: name === 'Turn' ? `/Room/${id}/Heading` : `/Room/${id}`,
    target: `/Room/Step${name}`,
  });
}

export function furniture(id: PieceId, x: number, attachment = ''): string {
  return `    def Xform "${id}"
    {
        double3 xformOp:translate = (${x}, 0, 0)
        uniform token[] xformOpOrder = ["xformOp:translate"]
        def Xform "Heading"
        {
            float xformOp:rotateY = 0
            uniform token[] xformOpOrder = ["xformOp:rotateY"]
            def "Model" (prepend references = @${id}.usdz@) {}
        }
${attachment}
    }`;
}

export function finish(id: PieceId, path: string): string {
  return `        def Material "Finish"
        {
            token outputs:surface.connect = <${path}/Finish/Surface.outputs:surface>
            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = ${id === 'A' ? '(0.694, 0.73, 0.701)' : '(0.091, 0.761, 0.456)'}
                token outputs:surface
            }
        }`;
}
