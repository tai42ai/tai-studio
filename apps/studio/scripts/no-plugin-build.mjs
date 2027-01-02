/** A module of the SDK's plugin build, of its tools, or Vite's stand-in for a Node module. */
const BUILD_MODULE =
  /[\\/]studio-sdk[\\/](?:src|dist)[\\/]plugin-build[\\/]|[\\/]node_modules[\\/](?:vite|@vitejs)[\\/]|__vite-browser-external/;

/**
 * Fails a browser build that holds the SDK's plugin build, which runs in Node.
 *
 * @type {import('vite').Plugin}
 */
export const refusePluginBuild = {
  name: 'tai-refuse-plugin-build',
  generateBundle(_options, bundle) {
    const held = Object.values(bundle)
      .flatMap((output) => (output.type === 'chunk' ? output.moduleIds : []))
      .filter((id) => BUILD_MODULE.test(id));
    if (held.length > 0) {
      this.error(`the browser bundle holds modules of a Node build: ${held.join(', ')}`);
    }
  },
};
