export class DebugUtils {
  /**
   * Master switch for development logging. Keep this off in anything shipped:
   * it also drives CONFIG.debug.hooks, and Foundry's Hooks.call/callAll log the
   * hook name and arguments *before* checking whether anyone is listening. That
   * fires for per-frame canvas hooks too, and devtools retains every logged
   * object, so leaving it on costs real frame time in a populated scene.
   */
  static enabled = false;

  static log_data(header, data, footer = "*****") {
    if (!DebugUtils.enabled) return;
    console.log(header);
    console.log(data);
    console.log(footer);
  }
}
