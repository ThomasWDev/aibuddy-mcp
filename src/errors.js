'use strict';

// Bad tool arguments: reported to the agent as an isError result, never a crash.
class ToolInputError extends Error {}

// Bad configuration found at startup: printed as one line, exit non-zero.
class ConfigError extends Error {}

module.exports = { ToolInputError, ConfigError };
