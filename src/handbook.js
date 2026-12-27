import { getThemePostcardProgress, LEVEL_GROUPS, LEVELS } from "./levels.js";

function createChapterCard(level, { completed, stats, activeLevelId, onSelect }) {
  const isDone = Boolean(completed[level.id]);
  const isCurrent = level.id === activeLevelId;
  const levelStats = stats[level.id];
  const bestMoves = levelStats?.bestMoves;
  const statText = Number.isInteger(bestMoves) && bestMoves > 0 ? ` · 最佳 ${bestMoves} 步` : "";
  const badgeLabel = isCurrent ? "当前" : isDone ? (levelStats?.noHint ? "零提示" : "已完成") : "";
  const isBento = level === LEVELS[0];
  const iconClass = isBento ? "chapter-ico bento-thumb" : "chapter-ico";
  const badgeClass = levelStats?.noHint && !isCurrent
    ? "chapter-badge visible gold"
    : "chapter-badge visible";

  const btnChapter = document.createElement("button");
  btnChapter.type = "button";
  btnChapter.className = `chapter-item${isDone ? " done" : ""}${isCurrent ? " active" : ""}`;
  btnChapter.innerHTML = `
    <div class="${iconClass}" aria-hidden="true">${isBento ? "" : level.emoji}</div>
    <div class="chapter-meta">
      <strong>${level.title}</strong>
      <span>${level.chapter} · ${level.pieces.length} 件${statText}</span>
    </div>
  `;
  const elBadge = document.createElement("span");
  elBadge.className = badgeLabel ? badgeClass : "chapter-arrow";
  elBadge.textContent = badgeLabel || "›";
  if (!badgeLabel) {
    elBadge.setAttribute("aria-hidden", "true");
  }
  btnChapter.append(elBadge);
  btnChapter.addEventListener("click", () => onSelect(level));
  return btnChapter;
}

function createPostcardCard(level, levelStats, onRead) {
  const btnPostcard = document.createElement("button");
  btnPostcard.type = "button";
  btnPostcard.className = "mini-postcard";
  const isBento = level === LEVELS[0];
  const artClass = isBento ? "mini-postcard-art bento-thumb" : "mini-postcard-art";
  const bestMoves = levelStats?.bestMoves;
  const bestText = Number.isInteger(bestMoves) && bestMoves > 0 ? ` · 最佳 ${bestMoves} 步` : "";
  btnPostcard.innerHTML = `
    <span class="${artClass}" aria-hidden="true">${isBento ? "" : level.emoji}</span>
    <div class="mini-postcard-top">
      <span class="mini-postcard-title">${level.winTitle}</span>
      <span class="mini-postcard-stamp">${level.date}</span>
    </div>
    <p class="mini-postcard-excerpt">${level.winStory}</p>
    <div class="mini-postcard-foot">
      <span>${level.chapter}${bestText}</span>
      <span class="mini-postcard-link">翻阅 →</span>
    </div>
  `;
  btnPostcard.addEventListener("click", () => onRead(level));
  return btnPostcard;
}

function createPostcardPuzzle(group, completed) {
  const { unlocked, count, total, isComplete } = getThemePostcardProgress(group, completed);
  const elPuzzle = document.createElement("figure");
  elPuzzle.className = "postcard-puzzle";
  const elCaption = document.createElement("figcaption");
  const statusText = isComplete ? "拼图已完成" : "明信片拼图";
  elCaption.textContent = `${statusText} · ${count} / ${total} 张`;
  elPuzzle.append(elCaption);

  if (isComplete) {
    const elPicture = document.createElement("img");
    elPicture.src = group.artwork.url;
    elPicture.alt = group.artwork.description;
    elPuzzle.append(elPicture);
    return elPuzzle;
  }

  const elTiles = document.createElement("div");
  elTiles.className = "postcard-puzzle-tiles";
  group.levels.forEach((level, index) => {
    const elTile = document.createElement("div");
    elTile.className = "postcard-puzzle-tile";
    if (unlocked[index]) {
      elTile.style.backgroundImage = `url("${group.artwork.url}")`;
      elTile.setAttribute("role", "img");
      elTile.setAttribute("aria-label", `${level.title}的拼图片段，已收集`);
    } else {
      elTile.textContent = level.title;
    }
    elTiles.append(elTile);
  });
  elPuzzle.append(elTiles);
  return elPuzzle;
}

function createHandbookGroup(title, gridClass) {
  const elGroup = document.createElement("section");
  const elTitle = document.createElement("h4");
  elTitle.className = "handbook-section-title";
  elTitle.textContent = title;
  const elGrid = document.createElement("div");
  elGrid.className = gridClass;
  elGroup.append(elTitle, elGrid);
  return { elGroup, elGrid };
}

function getGroupTitle(group) {
  return group.issue ? `月度主题第 ${group.issue} 期 · ${group.title}` : group.title;
}

/**
 * 按剧情目录分组展示章节，选关仍由游戏协调层处理。
 * @param {HTMLElement} elContainer 章节容器
 * @param {object} options 显示状态
 * @param {object} options.completed 通关记录
 * @param {object} options.stats 章节最佳纪录
 * @param {number|null} options.activeLevelId 当前剧情关卡 ID
 * @param {Function} options.onSelect 选关回调
 */
export function renderGroupedChapters(elContainer, options) {
  const elSections = document.createDocumentFragment();
  for (const group of LEVEL_GROUPS) {
    const { elGroup, elGrid } = createHandbookGroup(getGroupTitle(group), "chapters-grid");
    for (const level of group.levels) {
      elGrid.append(createChapterCard(level, options));
    }
    elSections.append(elGroup);
  }
  elContainer.replaceChildren(elSections);
}

/**
 * 展示已收藏的明信片，以及月度主题的拼图进度。
 * @param {HTMLElement} elContainer 明信片容器
 * @param {{completed: object, stats: object, onRead: Function}} options 显示状态
 */
export function renderGroupedPostcards(elContainer, { completed, stats, onRead }) {
  const elSections = document.createDocumentFragment();
  for (const group of LEVEL_GROUPS) {
    const collected = group.levels.filter((level) => completed[level.id]);
    if (!group.artwork && collected.length === 0) {
      continue;
    }
    const { elGroup, elGrid } = createHandbookGroup(getGroupTitle(group), "postcards-grid");
    if (group.artwork) {
      elGrid.before(createPostcardPuzzle(group, completed));
    }
    for (const level of collected) {
      elGrid.append(createPostcardCard(level, stats[level.id], onRead));
    }
    elSections.append(elGroup);
  }
  elContainer.replaceChildren(elSections);
}
