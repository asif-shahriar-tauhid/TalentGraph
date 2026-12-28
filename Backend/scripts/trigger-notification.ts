import { prisma } from "../src/app/lib/prisma";
import { NotificationService } from "../src/app/module/notification/notification.service";

const main = async () => {
  const [target, title, message] = process.argv.slice(2);
  if (!target) {
    console.error(
      "Usage: npm run notify:test -- <email-or-userId> [title] [message]",
    );
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ email: target }, { id: target }] },
    select: {
      id: true,
      email: true,
      _count: { select: { mobilePushTokens: true } },
    },
  });

  if (!user) {
    const candidates = await prisma.user.findMany({
      where: { role: "CANDIDATE" },
      select: { email: true },
      take: 10,
    });
    console.error(
      `User "${target}" not found in DB. Note: Dev Bypass (debug@example.com) is a client-only mock user with no DB record or JWT. Available candidates: ${candidates.map((c) => c.email).join(", ") || "none"}`,
    );
    process.exitCode = 1;
    return;
  }

  const { notification, fcm } = await NotificationService.sendTestNotification(
    user.id,
    { title, message },
  );

  console.log(
    JSON.stringify(
      {
        userId: user.id,
        email: user.email,
        registeredTokens: user._count.mobilePushTokens,
        notificationId: notification.id,
        fcm,
      },
      null,
      2,
    ),
  );
};

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
