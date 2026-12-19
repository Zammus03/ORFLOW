import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireActor } from "./lib/access";

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireActor(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", actor.userId).eq("read", false))
      .order("desc")
      .take(50);
    const read = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) => q.eq("userId", actor.userId).eq("read", true))
      .order("desc")
      .take(10);
    return { unreadCount: unread.length, items: [...unread, ...read] };
  },
});

export const markRead = mutation({
  args: { notificationId: v.optional(v.id("notifications")) },
  handler: async (ctx, { notificationId }) => {
    const actor = await requireActor(ctx);
    const targets = notificationId
      ? [await ctx.db.get(notificationId)]
      : await ctx.db
          .query("notifications")
          .withIndex("by_user_read", (q) => q.eq("userId", actor.userId).eq("read", false))
          .collect();
    for (const n of targets) {
      if (n && n.userId === actor.userId && !n.read) await ctx.db.patch(n._id, { read: true });
    }
  },
});
