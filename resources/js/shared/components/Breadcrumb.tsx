import React from 'react';
import { Link } from '@tanstack/react-router';
import { HomeIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { cn } from '../utils/cn';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  homeHref?: string;
}

export const Breadcrumb: React.FC<BreadcrumbProps> = ({ items, homeHref = '/' }) => {
  return (
    <nav className="flex mb-6" aria-label="Breadcrumb">
      <ol className="flex items-center space-x-4">
        {/* Home */}
        <li>
          <Link
            to={homeHref}
            className="text-subtle hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
          >
            <HomeIcon className="h-5 w-5" />
          </Link>
        </li>

        {/* Breadcrumb items */}
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const Icon = item.icon;

          return (
            <li key={index}>
              <div className="flex items-center">
                <ChevronRightIcon className="h-5 w-5 text-subtle" />
                {item.href && !isLast ? (
                  <Link
                    to={item.href}
                    className="ml-4 text-sm font-medium transition-colors text-muted hover:text-slate-700 dark:hover:text-slate-300"
                  >
                    {Icon && <Icon className="inline h-4 w-4 mr-1" />}
                    {item.label}
                  </Link>
                ) : (
                  <span
                    className={cn(
                      'ml-4 text-sm font-medium',
                      isLast ? 'text-strong' : 'text-muted'
                    )}
                  >
                    {Icon && <Icon className="inline h-4 w-4 mr-1" />}
                    {item.label}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
