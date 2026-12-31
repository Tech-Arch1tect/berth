import { createFileRoute } from '@tanstack/react-router';
import { PageNotFound } from '../../shared/errors/ErrorPages';

export const Route = createFileRoute('/_app/$')({
  component: PageNotFound,
});
