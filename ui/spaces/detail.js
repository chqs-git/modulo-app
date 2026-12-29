const USUAL_BRANCH = 'main';

export function spaceDetail({ name, folder, branch }) {
  return [folder !== name && folder, branch !== USUAL_BRANCH && branch].filter(Boolean).join(' · ');
}
