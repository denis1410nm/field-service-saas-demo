import { JoinForm } from "./join-form";

// The proxy already redirects signed-out visitors to /login?next=/join/<token>,
// so by the time this renders the user is signed in.
export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">You&apos;ve been invited</h1>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Confirm your name to join.
      </p>
      <JoinForm token={token} />
    </main>
  );
}
