function createBlindMap(engineIds, random = Math.random) {
  if (!Array.isArray(engineIds) || engineIds.length === 0) {
    throw new TypeError("engineIds must be a non-empty array");
  }
  if (new Set(engineIds).size !== engineIds.length || engineIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw new TypeError("engineIds must contain unique non-empty strings");
  }
  const shuffled = engineIds.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return Object.fromEntries(shuffled.map((id, index) => [id, "Движок " + String.fromCharCode(65 + index)]));
}

function withoutApiKeys(config) {
  return Object.fromEntries(
    Object.entries(config).map(([id, value]) => [id, { ...value, key: "" }])
  );
}

module.exports = { createBlindMap, withoutApiKeys };
