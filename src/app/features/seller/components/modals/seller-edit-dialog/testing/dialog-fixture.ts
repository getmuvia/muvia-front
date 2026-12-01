export function stubDialogMethods(): () => void {
  const prototype = HTMLDialogElement.prototype;
  const methods = {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  };
  const original = Object.getOwnPropertyDescriptors(prototype);

  for (const [name, method] of Object.entries(methods)) {
    Object.defineProperty(prototype, name, { configurable: true, value: method });
  }

  return () => {
    for (const name of Object.keys(methods)) {
      if (original[name]) {
        Object.defineProperty(prototype, name, original[name]);
      } else {
        Reflect.deleteProperty(prototype, name);
      }
    }
  };
}
