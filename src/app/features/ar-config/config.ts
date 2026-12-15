interface Controls {
  readonly lateral: string;
  readonly depth: string;
  readonly rotation: string;
  readonly visible: string;
  readonly show: string;
  readonly hide: string;
  readonly left: string;
  readonly right: string;
  readonly back: string;
  readonly forward: string;
  readonly center: string;
}

interface Choice {
  readonly label: string;
  readonly attribute: string;
}

interface Setting {
  readonly name: string;
  readonly piece: 'A' | 'B';
  readonly choices: Choice[];
}

// Author one property per variant set so switching one option preserves all other choices.
function settings(id: 'A' | 'B', labels: Controls): Setting[] {
  const steps = [0, -25, 25, -50, 50, -75, 75, -100, 100];
  const offsets = (axis: 'x' | 'z', negative: string, positive: string) => steps.map(cm => ({
    label: cm ? `${cm < 0 ? negative : positive}_${Math.abs(cm)}_cm` : labels.center,
    attribute: `double3 xformOp:translate:${axis} = (${axis === 'x' ? cm / 100 : 0}, 0, ${axis === 'z' ? cm / 100 : 0})`,
  }));

  return [
    { name: `${id}_${labels.lateral}`, piece: id, choices: offsets('x', labels.left, labels.right) },
    { name: `${id}_${labels.depth}`, piece: id, choices: offsets('z', labels.back, labels.forward) },
    {
      name: `${id}_${labels.rotation}`, piece: id,
      choices: Array.from({ length: 12 }, (_, i) => ({
        label: `${i * 30}_deg`,
        attribute: `float xformOp:rotateY = ${i * 30}`,
      })),
    },
    {
      name: `${id}_${labels.visible}`, piece: id,
      choices: [
        { label: labels.show, attribute: 'token visibility = "inherited"' },
        { label: labels.hide, attribute: 'token visibility = "invisible"' },
      ],
    },
  ];
}

function variantSet({ name, piece, choices }: Setting): string {
  const variants = choices.map(({ label, attribute }) => `        "${label}" {
            over "${piece}" {
                ${attribute}
            }
        }`).join('\n');
  return `    variantSet "${name}" = {
${variants}
    }`;
}

function furniture(id: 'A' | 'B', x: number): string {
  return `    def Xform "${id}"
    {
        double3 xformOp:translate:base = (${x}, 0, 0)
        uniform token[] xformOpOrder = ["xformOp:translate:base", "xformOp:translate:x", "xformOp:translate:z", "xformOp:rotateY"]
        def "Model" (prepend references = @${id}.usdz@) {}
    }`;
}

export function configLayer(separation: number, labels: Controls): string {
  const sets = [...settings('A', labels), ...settings('B', labels)];
  const defaults = sets.map(set => `        string ${set.name} = "${set.choices[0].label}"`);
  return `#usda 1.0
(
    defaultPrim = "Room"
    upAxis = "Y"
    metersPerUnit = 1
)
def Xform "Room" (
    variants = {
${defaults.join('\n')}
    }
    prepend variantSets = [${sets.map(set => `"${set.name}"`).join(', ')}]
)
{
${furniture('A', -separation / 2)}
${furniture('B', separation / 2)}
${sets.map(variantSet).join('\n')}
}
`;
}
