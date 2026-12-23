import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const local = createRequire(import.meta.url);

function render(mode) {
  const frame = {};
  frame.parent = mode === "standalone" ? frame : {};
  const modules = {
    react: {
      ...local("react"),
      useSyncExternalStore: (_, snapshot, serverSnapshot) => mode === "server" ? serverSnapshot() : snapshot(),
    },
  };
  function load(path) {
    const code = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(code, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const view = {};
    compileFunction(outputText, ["require", "exports", "window"])(
      id => modules[id] ?? local(id), view, mode === "server" ? undefined : frame,
    );
    return view;
  }
  const hub = load("utils/centralHubUrl.ts");
  modules["@/utils/centralHubUrl"] = hub;
  modules["./StandaloneOnly"] = load("components/StandaloneOnly.tsx");
  const sidebar = load("components/CeoSidebarFrame.tsx").default;
  return renderToStaticMarkup(createElement("div", null, createElement(sidebar, {
    nome: "Conta de teste", roleLabel: "Mentora", description: "Teste", brandSubtitle: "Mentoria",
    isActive: href => href === "/agenda",
    items: [
      { label: "Agenda", href: "/agenda" },
      { label: "Suporte no Hub", href: hub.mentoriaSupportUrl },
      { label: "Central de Suporte", href: hub.centralHubSupportUrl },
    ],
  }), createElement(modules["./StandaloneOnly"].StandaloneOnly, null, "Sair pelo cabeçalho")));
}

for (const mode of ["server", "embedded", "standalone"]) {
  test("Mentoria preserva o perfil e só oferece ações globais em janela própria (" + mode + ")", () => {
    const html = render(mode);
    for (const label of ["Agenda", "Mentora", "Conta de teste", "Abrir menu"]) assert.ok(html.includes(label));
    for (const label of ["Sair da plataforma", "Sair pelo cabeçalho", "Suporte no Hub", "Central de Suporte"]) {
      assert.equal(html.includes(label), mode === "standalone", label);
    }
  });
}
