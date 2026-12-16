"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useAuroraStore } from "@/store/useAuroraStore";

type NavItemId =
  | "overview"
  | "command"
  | "mission-management"
  | "atlas"
  | "fleet-coordination"
  | "simulation"
  | "vision"
  | "intel";

interface NavItem {
  id: NavItemId;
  label: string;
  shortCode: string;
  icon: ReactNode;
}

interface NavGroup {
  id: string;
  title: string;
  items: readonly NavItem[];
}

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "operations",
    title: "OPERATIONS",
    items: [
      {
        id: "overview",
        label: "Overview",
        shortCode: "OVR",
        icon: (
          <NavIcon>
            <rect x="3" y="3" width="6" height="6" rx="1.2" />
            <rect x="11" y="3" width="6" height="6" rx="1.2" />
            <rect x="3" y="11" width="6" height="6" rx="1.2" />
            <rect x="11" y="11" width="6" height="6" rx="1.2" />
          </NavIcon>
        ),
      },
      {
        id: "command",
        label: "Command",
        shortCode: "CMD",
        icon: (
          <NavIcon>
            <path d="M3 10h3l2-4.5 3.5 9L14 10h3" />
            <circle cx="10" cy="10" r="7.5" />
          </NavIcon>
        ),
      },
    ],
  },
  {
    id: "mission-planning",
    title: "MISSION PLANNING",
    items: [
      {
        id: "mission-management",
        label: "Mission Management",
        shortCode: "UAV-01",
        icon: (
          <NavIcon>
            <path d="M4 5.5h12" />
            <path d="M4 10h8" />
            <path d="M4 14.5h10" />
            <circle cx="15.5" cy="10" r="1.75" />
          </NavIcon>
        ),
      },
      {
        id: "atlas",
        label: "Atlas",
        shortCode: "UAV-04",
        icon: (
          <NavIcon>
            <polygon points="3.5,5.5 8,3.5 12,5.5 16.5,3.5 16.5,14.5 12,16.5 8,14.5 3.5,16.5" />
            <path d="M8 3.5v11" />
            <path d="M12 5.5v11" />
          </NavIcon>
        ),
      },
    ],
  },
  {
    id: "fleet-operations",
    title: "FLEET OPERATIONS",
    items: [
      {
        id: "fleet-coordination",
        label: "Fleet & Coordination",
        shortCode: "UAV-02",
        icon: (
          <NavIcon>
            <circle cx="10" cy="5" r="2" />
            <circle cx="5" cy="14.5" r="2" />
            <circle cx="15" cy="14.5" r="2" />
            <path d="M8.8 6.7 6.2 12.8" />
            <path d="M11.2 6.7 13.8 12.8" />
            <path d="M7 14.5h6" />
          </NavIcon>
        ),
      },
      {
        id: "simulation",
        label: "Simulation",
        shortCode: "SIM",
        icon: (
          <NavIcon>
            <polygon points="6,4.5 16,10 6,15.5" />
            <path d="M3.5 4.5v11" />
          </NavIcon>
        ),
      },
    ],
  },
  {
    id: "intelligence",
    title: "INTELLIGENCE",
    items: [
      {
        id: "vision",
        label: "Vision",
        shortCode: "UAV-03",
        icon: (
          <NavIcon>
            <path d="M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5z" />
            <circle cx="10" cy="10" r="2.2" />
          </NavIcon>
        ),
      },
      {
        id: "intel",
        label: "Intel",
        shortCode: "UAV-05",
        icon: (
          <NavIcon>
            <path d="M4.5 16V11" />
            <path d="M10 16V6" />
            <path d="M15.5 16V8.5" />
            <path d="M3 16h14" />
          </NavIcon>
        ),
      },
    ],
  },
];

interface SidebarNavProps {
  menuTriggerRef?: RefObject<HTMLButtonElement | null>;
}

export function SidebarNav({ menuTriggerRef }: SidebarNavProps) {
  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const commandStatusOpen = useAuroraStore((s) => s.commandStatusOpen);
  const activeFleetTab = useAuroraStore((s) => s.activeFleetTab);
  const sidebarCollapsed = useAuroraStore((s) => s.sidebarCollapsed);
  const mobileNavOpen = useAuroraStore((s) => s.mobileNavOpen);
  const toggleSidebarCollapsed = useAuroraStore((s) => s.toggleSidebarCollapsed);
  const setMobileNavOpen = useAuroraStore((s) => s.setMobileNavOpen);
  const returnToSwarm = useAuroraStore((s) => s.returnToSwarm);
  const openCommandStatus = useAuroraStore((s) => s.openCommandStatus);
  const navigateToWorkspace = useAuroraStore((s) => s.navigateToWorkspace);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  const [tooltipItemId, setTooltipItemId] = useState<NavItemId | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const drawerNavRef = useRef<HTMLElement | null>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setPortalTarget(document.body);
  }, []);

  const activeNavId: NavItemId =
    selectedDroneId === null
      ? commandStatusOpen
        ? "command"
        : "overview"
      : selectedDroneId === "COMMAND"
        ? "mission-management"
        : selectedDroneId === "ATLAS"
          ? "atlas"
          : selectedDroneId === "FLEET"
            ? activeFleetTab === "simulation"
              ? "simulation"
              : "fleet-coordination"
            : selectedDroneId === "VISION"
              ? "vision"
              : "intel";

  const handleSelectNavItem = useCallback(
    (id: NavItemId) => {
      switch (id) {
        case "overview":
          returnToSwarm();
          break;
        case "command":
          openCommandStatus();
          break;
        case "mission-management":
          navigateToWorkspace("COMMAND");
          break;
        case "atlas":
          navigateToWorkspace("ATLAS");
          break;
        case "fleet-coordination":
          navigateToWorkspace("FLEET", { fleetTab: "fleet" });
          break;
        case "simulation":
          navigateToWorkspace("FLEET", { fleetTab: "simulation" });
          break;
        case "vision":
          navigateToWorkspace("VISION");
          break;
        case "intel":
          navigateToWorkspace("INTEL");
          break;
      }
    },
    [navigateToWorkspace, openCommandStatus, returnToSwarm]
  );

  const dismissMobileDrawer = useCallback(
    (restoreFocus: boolean) => {
      setMobileNavOpen(false);
      if (restoreFocus) {
        requestAnimationFrame(() => {
          menuTriggerRef?.current?.focus();
        });
      }
    },
    [menuTriggerRef, setMobileNavOpen]
  );

  useEffect(() => {
    if (!mobileNavOpen) return;
    drawerCloseBtnRef.current?.focus();

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismissMobileDrawer(true);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dismissMobileDrawer, mobileNavOpen]);

  const handleNavKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    containerRef: RefObject<HTMLElement | null>
  ) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;

    const buttons = Array.from(
      containerRef.current?.querySelectorAll<HTMLButtonElement>(
        "button[data-nav-item]"
      ) ?? []
    );
    if (buttons.length === 0) return;

    event.preventDefault();
    const currentIndex = buttons.findIndex(
      (btn) => btn === document.activeElement
    );

    let nextIndex = 0;
    if (event.key === "ArrowDown") {
      nextIndex =
        currentIndex < 0 ? 0 : (currentIndex + 1) % buttons.length;
    } else if (event.key === "ArrowUp") {
      nextIndex =
        currentIndex < 0
          ? buttons.length - 1
          : (currentIndex - 1 + buttons.length) % buttons.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = buttons.length - 1;
    }

    buttons[nextIndex]?.focus();
  };

  if (swarmPhase !== "active") return null;

  const renderGroups = (compact: boolean, closeDrawerOnSelect: boolean) => (
    <div className="space-y-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.id}>
          {compact ? (
            <div
              className="mx-2 mb-1.5 border-t border-white/10"
              aria-hidden="true"
            />
          ) : (
            <p className="aurora-mono mb-1.5 px-2.5 text-[10px] font-medium tracking-[0.2em] uppercase text-[var(--aurora-text-muted)]">
              {group.title}
            </p>
          )}
          <div className="space-y-1">
            {group.items.map((item) => {
              const isActive = activeNavId === item.id;
              return (
                <div key={item.id} className="relative">
                  <button
                    type="button"
                    data-nav-item={item.id}
                    aria-current={isActive ? "page" : undefined}
                    aria-label={item.label}
                    title={compact ? item.label : undefined}
                    onClick={() => {
                      handleSelectNavItem(item.id);
                      if (closeDrawerOnSelect) {
                        setMobileNavOpen(false);
                      }
                    }}
                    onMouseEnter={() => {
                      if (compact) setTooltipItemId(item.id);
                    }}
                    onMouseLeave={() => {
                      if (compact) {
                        setTooltipItemId((prev) =>
                          prev === item.id ? null : prev
                        );
                      }
                    }}
                    onFocus={() => {
                      if (compact) setTooltipItemId(item.id);
                    }}
                    onBlur={() => {
                      if (compact) {
                        setTooltipItemId((prev) =>
                          prev === item.id ? null : prev
                        );
                      }
                    }}
                    className={`group relative flex w-full items-center rounded-lg border text-left transition ${
                      compact
                        ? "justify-center px-2 py-2.5"
                        : "gap-2.5 px-2.5 py-2"
                    } ${
                      isActive
                        ? "border-[#3894ff]/65 bg-[#3894ff]/16 text-white shadow-[0_0_16px_rgba(56,148,255,0.16)]"
                        : "border-transparent text-[var(--aurora-text-secondary)] hover:border-white/12 hover:bg-white/[0.04] hover:text-[var(--aurora-text-primary)]"
                    }`}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[#3894ff]"
                      />
                    )}
                    <span
                      className={
                        isActive
                          ? "text-[#8dc2ff]"
                          : "text-[var(--aurora-text-secondary)] group-hover:text-white"
                      }
                    >
                      {item.icon}
                    </span>
                    {!compact && (
                      <span className="truncate text-[13px] font-medium tracking-tight">
                        {item.label}
                      </span>
                    )}
                  </button>

                  {compact && tooltipItemId === item.id && (
                    <span
                      role="tooltip"
                      className="aurora-glass pointer-events-none absolute top-1/2 left-[calc(100%+10px)] z-50 -translate-y-1/2 rounded-md border border-white/15 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-white shadow-xl"
                    >
                      {item.label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Desktop collapsible navigation sidebar */}
      <aside
        aria-label="Primary navigation sidebar"
        onMouseEnter={() => setHoveredControl(true)}
        onMouseLeave={() => setHoveredControl(false)}
        className={`aurora-glass pointer-events-auto relative z-30 hidden flex-col justify-between rounded-2xl border border-white/12 transition-[width] duration-200 md:my-2.5 md:ml-3 md:flex md:shrink-0 ${
          sidebarCollapsed ? "w-[56px] p-1.5" : "w-[224px] p-3"
        }`}
      >
        <div
          className={`flex-1 pr-0.5 ${
            sidebarCollapsed
              ? "overflow-visible"
              : "aurora-scroll overflow-y-auto"
          }`}
        >
          {!sidebarCollapsed && (
            <div className="mb-3 flex items-center justify-between px-2">
              <span className="aurora-mono text-[10px] tracking-[0.22em] uppercase text-[var(--aurora-text-muted)]">
                CONSOLE NAV
              </span>
              <span className="aurora-mono text-[10px] text-[#8dc2ff]">
                8 VIEWS
              </span>
            </div>
          )}

          <nav
            ref={desktopNavRef}
            aria-label="Primary navigation"
            onKeyDown={(e) => handleNavKeyDown(e, desktopNavRef)}
          >
            {renderGroups(sidebarCollapsed, false)}
          </nav>
        </div>

        <div className="mt-2 border-t border-white/10 pt-2">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-expanded={!sidebarCollapsed}
            aria-label={
              sidebarCollapsed
                ? "Expand navigation sidebar"
                : "Collapse navigation sidebar"
            }
            title={
              sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
            }
            className={`aurora-mono flex w-full items-center rounded-lg border border-white/10 bg-white/[0.03] text-[10px] tracking-[0.14em] uppercase text-[var(--aurora-text-secondary)] transition hover:border-white/25 hover:text-white ${
              sidebarCollapsed
                ? "justify-center px-1.5 py-2"
                : "justify-between px-2.5 py-2"
            }`}
          >
            {!sidebarCollapsed && <span>Collapse</span>}
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-3.5 w-3.5 transition-transform ${
                sidebarCollapsed ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            >
              <path d="M12.5 5 7.5 10l5 5" />
            </svg>
          </button>
        </div>
      </aside>

      {/* Mobile slide-over navigation drawer (portaled to document.body above header/workspace/footer) */}
      {mobileNavOpen &&
        portalTarget &&
        createPortal(
          <div className="pointer-events-auto fixed inset-0 z-50 md:hidden">
            <button
              type="button"
              aria-label="Close navigation drawer backdrop"
              onClick={() => dismissMobileDrawer(true)}
              className="absolute inset-0 bg-black/65 backdrop-blur-xs"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-label="Navigation drawer"
              className="aurora-glass relative flex h-full w-[264px] max-w-[82vw] flex-col border-r border-white/15 bg-[#0b1019]/95 p-4 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <p className="aurora-mono text-[10px] tracking-[0.22em] uppercase text-[#8dc2ff]">
                    GUARDIAN GIS
                  </p>
                  <p className="text-xs font-medium text-[var(--aurora-text-primary)]">
                    Navigation
                  </p>
                </div>
                <button
                  ref={drawerCloseBtnRef}
                  type="button"
                  aria-label="Close navigation drawer"
                  onClick={() => dismissMobileDrawer(true)}
                  className="aurora-mono rounded-lg border border-white/14 bg-white/[0.04] px-2.5 py-1 text-[10px] tracking-[0.14em] uppercase text-[var(--aurora-text-secondary)] hover:border-white/30 hover:text-white"
                >
                  Close
                </button>
              </div>

              <nav
                ref={drawerNavRef}
                aria-label="Mobile navigation"
                onKeyDown={(e) => handleNavKeyDown(e, drawerNavRef)}
                className="aurora-scroll flex-1 overflow-y-auto"
              >
                {renderGroups(false, true)}
              </nav>
            </div>
          </div>,
          portalTarget
        )}
    </>
  );
}
