// Group all tabs in the current window by domain,
// and name each tab group after that domain.

chrome.action.onClicked.addListener(() => {
  groupTabsByDomain().catch((err) => console.error('Grouping error:', err));
});

async function groupTabsByDomain() {
  // Get all tabs in the current window
  const tabs = await chrome.tabs.query({ currentWindow: true });

  if (!tabs.length) return;

  const byDomain = new Map();

  for (const tab of tabs) {
    // Skip pinned tabs so we don't mess with your anchors
    if (tab.pinned) continue;
    if (!tab.url) continue;

    let hostname;
    try {
      hostname = new URL(tab.url).hostname;
    } catch {
      // Skip chrome://, edge://, file://, etc.
      continue;
    }

    // Derive a simplified base domain (without common prefixes/suffixes).
    const base = getBaseDomain(hostname);

    if (!byDomain.has(base)) {
      byDomain.set(base, []);
    }
    byDomain.get(base).push(tab.id);
  }

  const windowId = tabs[0].windowId;

  // Simple rotating colors for groups (Chrome's allowed tab group colors)
  const COLORS = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];
  let colorIndex = 0;

  // Collect tab IDs that belong to domains with only one open tab.
  const singles = [];

  for (const [domain, tabIds] of byDomain.entries()) {
    // Skip empty domain buckets (shouldn't happen but guards anyway)
    if (!tabIds.length) continue;
    if (tabIds.length === 1) {
      // Defer grouping single-tab domains; we'll group them later into "Other".
      singles.push(tabIds[0]);
      continue;
    }

    // Create a group for this domain in the current window when there are multiple tabs.
    const groupId = await chrome.tabs.group({
      tabIds,
      createProperties: { windowId }
    });

    // Assign a color for this group cycling through the defined palette.
    const color = COLORS[colorIndex % COLORS.length];
    colorIndex++;

    // Name the group after the domain and give it a color.
    // Capitalize the first letter of the group name for readability.
    const title = domain.charAt(0).toUpperCase() + domain.slice(1);
    await chrome.tabGroups.update(groupId, {
      title,
      color
    });
  }

  // If there are single-tab domains, group them under "Other".
  if (singles.length) {
    const otherGroupId = await chrome.tabs.group({
      tabIds: singles,
      createProperties: { windowId }
    });
    const color = COLORS[colorIndex % COLORS.length];
    // Advance the color index for consistency in subsequent uses.
    colorIndex++;
    await chrome.tabGroups.update(otherGroupId, {
      title: 'Other',
      color
    });
  }
}

/**
 * Compute a simplified base domain from a full hostname by removing
 * common prefixes such as "www." and suffixes like TLDs.
 *
 * For example:
 *   www.github.com -> github
 *   docs.google.com -> google
 *   mail.yahoo.co.uk -> yahoo
 *
 * This heuristic attempts to handle two-level TLDs (e.g. "co.uk")
 * by checking whether the final segment is two characters long.
 *
 * @param {string} hostname - The full hostname (without protocol).
 * @returns {string} The simplified base domain.
 */
function getBaseDomain(hostname) {
  const host = hostname.replace(/^www\./, '');
  const parts = host.split('.');
  if (parts.length === 1) {
    return parts[0];
  }
  const last = parts[parts.length - 1];
  // If the last segment is two characters and there are at least three parts, treat the last two segments as the TLD (e.g. "co.uk").
  if (last.length === 2 && parts.length > 2) {
    return parts[parts.length - 3];
  }
  // Otherwise, use the second-to-last segment as the base domain.
  return parts[parts.length - 2];
}
