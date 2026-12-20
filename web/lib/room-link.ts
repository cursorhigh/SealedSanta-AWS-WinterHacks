export function buildRoomLink(origin: string, roomId: string): string {
  if (origin === "") {
    return "";
  }
  return `${origin}/room?id=${encodeURIComponent(roomId)}`;
}

export function buildInviteShareText(roomName: string, budget: number, inviteLink: string): string {
  if (inviteLink === "") {
    return "";
  }
  const name = roomName.trim();
  const title = name === "" ? "my Sealed Santa gift exchange" : `"${name}" on Sealed Santa`;
  const budgetPart = budget > 0 ? ` (budget: ₹${budget.toLocaleString("en-IN")})` : "";
  return `Join ${title}${budgetPart}: ${inviteLink}`;
}
