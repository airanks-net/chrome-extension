// Minimal ambient `chrome` typing for code that runs inside `worker.evaluate(...)` /
// `page.evaluate(...)` callbacks — i.e. inside the real extension's browser context, not
// this test file's own Node context. No @types/chrome dependency is installed (Global
// Constraints: no new deps without flagging it), so this covers exactly the two calls
// these e2e tests make.
declare const chrome: {
  tabs: {
    create(props: { url: string; active: boolean }): Promise<{ id?: number }>;
  };
  action: {
    getBadgeText(details: { tabId: number }): Promise<string>;
  };
};
