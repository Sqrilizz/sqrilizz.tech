export const DISCORD_USER_ID = "1401591841115078862";
export const LANYARD_API = "https://api.lanyard.rest/v1/users/";
export const LANYARD_WS = "wss://api.lanyard.rest/socket";

export function getMainActivity(activities) {
  if (!activities || activities.length === 0) return null;

  const priorities = {
    "Custom Status": 1,
    Spotify: 5,
    "Visual Studio Code": 4,
    Code: 4,
    WebStorm: 4,
    "IntelliJ IDEA": 4,
  };

  return (
    activities
      .filter((activity) => activity.type !== 4)
      .sort(
        (a, b) => (priorities[b.name] || 3) - (priorities[a.name] || 3),
      )[0] || null
  );
}

export function getDiscordAvatarUrl(user, size = 64) {
  if (!user || !user.avatar) return null;
  const extension = user.avatar.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${extension}?size=${size}`;
}

export function getDefaultDiscordAvatarUrl(user, size = 64) {
  if (!user) return null;
  if (user.discriminator === "0") {
    const index = parseInt(user.id) >> 22;
    return `https://cdn.discordapp.com/embed/avatars/${index % 6}.png?size=${size}`;
  }
  const discriminator = parseInt(user.discriminator);
  return `https://cdn.discordapp.com/embed/avatars/${discriminator % 5}.png?size=${size}`;
}

export function getActivityImageUrl(activity, type = "large", size = 64) {
  if (!activity || !activity.assets) return null;
  const imageKey =
    type === "large"
      ? activity.assets.large_image
      : activity.assets.small_image;
  if (!imageKey) return null;

  if (imageKey.startsWith("mp:external/")) {
    const parts = imageKey.split("/");
    const protocolIndex = parts.findIndex(
      (part) => part === "https" || part === "http",
    );
    if (protocolIndex !== -1) {
      const protocol = parts[protocolIndex];
      const urlParts = parts.slice(protocolIndex + 1);
      return `${protocol}://${urlParts.join("/")}`;
    }
    return null;
  }

  if (imageKey.startsWith("http://") || imageKey.startsWith("https://")) {
    return imageKey;
  }

  if (activity.application_id) {
    return `https://cdn.discordapp.com/app-assets/${activity.application_id}/${imageKey}.png?size=${size}`;
  }

  return null;
}
