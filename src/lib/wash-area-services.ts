const washAreaServiceNames = new Set(["normal wash", "uria wash", "detergent wash"]);

export function isWashAreaService<T extends { name: string }>(washType: T) {
  return washAreaServiceNames.has(washType.name.trim().toLowerCase());
}

export function filterWashAreaServices<T extends { name: string }>(washTypes: T[]) {
  return washTypes.filter(isWashAreaService);
}
