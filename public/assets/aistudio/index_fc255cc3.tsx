import { createFileRoute } from '@tanstack/react-router';
import { Workspace } from '@/components/mersal/workspace';
import { pageHead } from '@/lib/mersal';
export const Route = createFileRoute('/')({ head: () => pageHead('نظرة عامة'), component: Index });
function Index() { return <Workspace portal="admin" section="overview" language="ar" q="" status="all" period="week" />; }
