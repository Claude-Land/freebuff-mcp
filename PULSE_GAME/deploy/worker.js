/**
 * Static asset worker for the PULSE site.
 * All game files (build output) are served from the Sites assets binding.
 */
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
