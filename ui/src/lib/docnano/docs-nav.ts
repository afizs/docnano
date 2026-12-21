export type DocsNavItem = {
  path: string;
  label: string;
  description: string;
};

export const docsNav: DocsNavItem[] = [
  {
    path: "/docs#overview",
    label: "Overview",
    description: "What DocNano is and how the workbench runs on your CPU.",
  },
  {
    path: "/docs#installation",
    label: "Installation",
    description: "Install DocNano with uv and download the OCR model.",
  },
  {
    path: "/docs#web-ui",
    label: "Workbench",
    description: "Workbench, library, search, and the local HTTP API.",
  },
  {
    path: "/docs#python-api",
    label: "Python API",
    description: "DocNano class, parse_document helper, and batch parsing.",
  },
  {
    path: "/docs#cli",
    label: "Command Line",
    description: "CLI arguments, output formats, and terminal usage.",
  },
  {
    path: "/docs#module-reference",
    label: "Module Reference",
    description: "Project structure, dependencies, and sample files.",
  },
];
