// Nâng dự án của phiên bản cũ lên schema hiện tại. Mỗi bước chỉ nâng một phiên bản.
export const DEFAULT_WATERMARK = { style: 'mark', corner: 'topRight', opacity: 0.3 };

const STEPS = {
  1: (p) => {
    p.export.watermark = { ...DEFAULT_WATERMARK };
    p.schemaVersion = 2;
  },
};

export function migrateProject(project) {
  if (!project?.export || !STEPS[project.schemaVersion]) return project;
  const p = structuredClone(project);
  while (STEPS[p.schemaVersion]) STEPS[p.schemaVersion](p);
  return p;
}
