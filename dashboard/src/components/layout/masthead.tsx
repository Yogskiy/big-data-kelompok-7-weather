"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { APP_META } from "@/lib/constants";
import {
  ALL_NAV_ITEMS,
  MORE_NAV_ITEMS,
  PRIMARY_NAV_ITEMS,
  isMoreGroupActive,
  isRouteActive,
} from "@/lib/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function Masthead() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const moreActive = isMoreGroupActive(pathname);

  return (
    <header className="relative z-30 w-full h-[56px] lg:h-[60px] border-b border-outline flex items-center justify-between gap-4 lg:gap-6">
      <Link
        href="/"
        className="font-headline text-[19px] md:text-[21px] font-medium text-on-surface tracking-[-0.015em] whitespace-nowrap hover:text-primary transition-colors duration-[120ms] ease-out"
      >
        {APP_META.productName}
      </Link>

      {/* Desktop horizontal editorial navigation */}
      <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-7 h-full">
        {PRIMARY_NAV_ITEMS.map((item) => {
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "h-full inline-flex items-center border-b-2 text-[15px] transition-colors duration-[120ms] ease-out",
                active
                  ? "border-accent text-on-surface font-semibold"
                  : "border-transparent text-on-surface-muted hover:text-on-surface font-medium",
              )}
            >
              {item.label}
            </Link>
          );
        })}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Menu halaman lainnya"
              className={cn(
                "h-full inline-flex items-center gap-1 border-b-2 text-[15px] transition-colors duration-[120ms] ease-out cursor-pointer bg-transparent",
                moreActive
                  ? "border-accent text-on-surface font-semibold"
                  : "border-transparent text-on-surface-muted hover:text-on-surface font-medium",
              )}
            >
              <span>Lainnya</span>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={4}>
            {MORE_NAV_ITEMS.map((item) => {
              const active = isRouteActive(pathname, item.href);
              return (
                <DropdownMenuItem key={item.href} asChild>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "w-full justify-between",
                      active && "font-semibold bg-surface-tinted",
                    )}
                  >
                    <span>{item.label}</span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-accent"
                      />
                    ) : null}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>

      {/* Tablet & Mobile drawer trigger (44px touch target) */}
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Trigger asChild>
          <button
            type="button"
            aria-label="Buka menu navigasi"
            className="lg:hidden min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-outline bg-surface text-on-surface hover:border-primary transition-colors duration-[120ms] ease-out cursor-pointer"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span className="font-label text-[14px] font-medium">Menu</span>
          </button>
        </Dialog.Trigger>

        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-on-surface/25 lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 right-0 z-50 w-full max-w-[320px] border-l border-outline bg-surface p-5 flex flex-col gap-4 lg:hidden"
          >
            <div className="flex items-center justify-between pb-3 border-b border-outline">
              <Dialog.Title className="font-headline text-[19px] font-medium text-on-surface">
                Navigasi
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Tutup menu navigasi"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-sm border border-outline text-on-surface hover:border-primary cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <nav aria-label="Navigasi seluler" className="flex flex-col gap-1 overflow-y-auto">
              {ALL_NAV_ITEMS.map((item) => {
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "min-h-[44px] flex items-center justify-between px-3 py-2 rounded-sm text-[15px] transition-colors duration-[120ms] ease-out",
                      active
                        ? "bg-surface-tinted text-on-surface font-semibold border-l-2 border-accent"
                        : "text-on-surface-muted hover:text-on-surface hover:bg-surface-tinted/60 font-medium",
                    )}
                  >
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </header>
  );
}
