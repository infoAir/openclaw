import { beforeEach, describe, expect, it, vi } from "vitest";

const loadConfigMock = vi.fn(() => ({ models: { providers: {} } }));
const ensureOpenClawModelsJsonMock = vi.fn(async () => ({ wrote: false }));
const resolveOpenClawAgentDirMock = vi.fn(() => "/tmp/openclaw-agent");
const discoverAuthStorageMock = vi.fn(() => ({}));
const discoverModelsMock = vi.fn(() => ({
  getAll: () => [],
}));

vi.mock("../config/config.js", () => ({
  loadConfig: loadConfigMock,
}));

vi.mock("./models-config.js", () => ({
  ensureOpenClawModelsJson: ensureOpenClawModelsJsonMock,
}));

vi.mock("./agent-paths.js", () => ({
  resolveOpenClawAgentDir: resolveOpenClawAgentDirMock,
}));

vi.mock("./pi-model-discovery.js", () => ({
  discoverAuthStorage: discoverAuthStorageMock,
  discoverModels: discoverModelsMock,
}));

describe("context lazy loading", () => {
  beforeEach(() => {
    vi.resetModules();
    loadConfigMock.mockClear();
    ensureOpenClawModelsJsonMock.mockClear();
    resolveOpenClawAgentDirMock.mockClear();
    discoverAuthStorageMock.mockClear();
    discoverModelsMock.mockClear();
  });

  it("does not load config on module import", async () => {
    await import("./context.js");
    expect(loadConfigMock).not.toHaveBeenCalled();
  });

  it("starts loading once context tokens are requested", async () => {
    const mod = await import("./context.js");
    expect(loadConfigMock).not.toHaveBeenCalled();

    mod.lookupContextTokens("openai/gpt-5");
    await Promise.resolve();

    expect(loadConfigMock).toHaveBeenCalledTimes(1);
    expect(ensureOpenClawModelsJsonMock).toHaveBeenCalledTimes(1);
  });
});
