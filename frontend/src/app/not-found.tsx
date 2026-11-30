import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 bg-canvas-ground">
      <div className="max-w-md w-full text-center space-y-4">
        <h1 className="text-2xl font-medium text-earth-primary">Page not found</h1>
        <p className="text-sm text-earth-secondary">
          The page you are looking for could not be found.
        </p>
        <Link
          href="/"
          className="inline-flex h-9 px-4 items-center bg-forest-800 text-white text-sm font-medium rounded-md hover:bg-forest-900 active:scale-[0.98] transition-colors duration-120"
        >
          Return home
        </Link>
      </div>
    </div>
  );
}
