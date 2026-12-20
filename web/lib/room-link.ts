export function buildRoomLink(origin: string, roomId: string): string {
  if (origin === "") {
    return "";
  }
  return `${origin}/room?id=${encodeURIComponent(roomId)}`;
}

export function buildInviteShareText(roomName: string, budget: string, inviteLink: string): string {
  if (inviteLink === "") {
    return "";
  }
  const name = roomName.trim();
  const budgetText = budget.trim();
  const title = name === "" ? "my Sealed Santa gift exchange" : `"${name}" on Sealed Santa`;
  const budgetPart = budgetText === "" ? "" : ` (budget: ${budgetText})`;
  return `Join ${title}${budgetPart}: ${inviteLink}`;
}
