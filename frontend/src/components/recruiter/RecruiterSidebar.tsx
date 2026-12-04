import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutGrid,
  PlusCircle,
  Search,
  MessageSquare,
  CreditCard,
  Briefcase,
  Users,
  Menu,
  X,
  LogOut,
  User,
  Building2,
} from "lucide-react";
import { useAuth } from "@/context";
import {
  getAvatarVersion,
  fetchRecruiterAvatarBlob,
  getRecruiterCompany,
  fetchRecruiterCompanyLogoBlob,
  getLogoVersion,
} from "@/lib/recruiter-api";
import type { Company } from "@/types/recruiter-profile";

export interface RecruiterSidebarProps {
  activeTab?: string;
  className?: string;
  avatarVersion?: string | number;
  company?: Company | null;
  companyOwnerId?: string | null;
}

export const RecruiterSidebar: React.FC<RecruiterSidebarProps> = ({
  activeTab = "dashboard",
  className = "",
  avatarVersion: propAvatarVersion,
  company: propCompany,
  companyOwnerId,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();

  const displayName =
    `${user?.firstName ?? ""}`.trim() || `${user?.lastName ?? ""}`.trim()
      ? `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim()
      : "Recruiter";

  const [internalCompany, setInternalCompany] = useState<Company | null>(
    propCompany !== undefined ? propCompany : null,
  );
  const [internalCompanyOwnerId, setInternalCompanyOwnerId] = useState<
    string | null
  >(user?.id ?? null);
  const previousCompanyUserIdRef = useRef<string | undefined>(user?.id);

  const [propCompanyRecord, setPropCompanyRecord] = useState<{
    prop: Company | null | undefined;
    ownerId: string | null;
  }>({
    prop: propCompany,
    ownerId: companyOwnerId ?? user?.id ?? null,
  });

  // Track propCompany changes without transferring ownership on user change alone
  if (propCompany !== propCompanyRecord.prop) {
    setPropCompanyRecord({
      prop: propCompany,
      ownerId: companyOwnerId ?? user?.id ?? null,
    });
  }

  const [syncedAvatarVersion, setSyncedAvatarVersion] = useState<
    string | number | undefined
  >(() => getAvatarVersion());
  const [syncedLogoVersion, setSyncedLogoVersion] = useState<
    string | number | undefined
  >(() => getLogoVersion());

  // Fetch company on mount or when user identity changes if not provided as prop
  useEffect(() => {
    let isMounted = true;
    const abortController = new AbortController();

    const loadCompany = async () => {
      const requestUserId = user?.id;
      if (previousCompanyUserIdRef.current !== user?.id) {
        previousCompanyUserIdRef.current = user?.id;
        setInternalCompany(null);
        setInternalCompanyOwnerId(user?.id ?? null);
      }

      if (!user?.id) {
        setInternalCompany(null);
        setInternalCompanyOwnerId(null);
        return;
      }

      if (propCompany !== undefined) {
        setInternalCompany(null);
        setInternalCompanyOwnerId(user?.id ?? null);
        return;
      }

      try {
        const data = await getRecruiterCompany(abortController.signal);
        if (
          !isMounted ||
          abortController.signal.aborted ||
          user?.id !== requestUserId
        )
          return;
        setInternalCompany(data);
        setInternalCompanyOwnerId(requestUserId ?? null);
      } catch {
        if (
          isMounted &&
          !abortController.signal.aborted &&
          user?.id === requestUserId
        ) {
          setInternalCompany(null);
          setInternalCompanyOwnerId(null);
        }
      }
    };

    void loadCompany();

    return () => {
      isMounted = false;
      abortController.abort();
    };
  }, [user?.id, propCompany, syncedLogoVersion]);

  useEffect(() => {
    const handleAvatarVersionUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<string | number>;
      setSyncedAvatarVersion(customEvent.detail);
    };
    const handleLogoVersionUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<string | number>;
      setSyncedLogoVersion(customEvent.detail);
    };
    window.addEventListener(
      "gigly:recruiter-avatar-version-updated",
      handleAvatarVersionUpdate,
    );
    window.addEventListener(
      "gigly:avatar-version-updated",
      handleAvatarVersionUpdate,
    );
    window.addEventListener(
      "gigly:recruiter-company-logo-version-updated",
      handleLogoVersionUpdate,
    );
    return () => {
      window.removeEventListener(
        "gigly:recruiter-avatar-version-updated",
        handleAvatarVersionUpdate,
      );
      window.removeEventListener(
        "gigly:avatar-version-updated",
        handleAvatarVersionUpdate,
      );
      window.removeEventListener(
        "gigly:recruiter-company-logo-version-updated",
        handleLogoVersionUpdate,
      );
    };
  }, []);

  const validPropCompany = (() => {
    if (!user?.id) {
      return null;
    }
    if (propCompany === undefined) {
      return undefined;
    }
    const effectivePropOwnerId =
      companyOwnerId !== undefined ? companyOwnerId : propCompanyRecord.ownerId;
    // Reject propCompany if it was not supplied for the current authenticated user
    if (propCompany !== null && effectivePropOwnerId !== user.id) {
      return null;
    }
    return propCompany;
  })();

  const validInternalCompany =
    user?.id && internalCompanyOwnerId === user.id ? internalCompany : null;

  const effectiveCompany = !user?.id
    ? null
    : validPropCompany !== undefined
      ? validPropCompany
      : validInternalCompany;

  const hasLinkedCompany = Boolean(
    effectiveCompany && (effectiveCompany.id || effectiveCompany.name),
  );

  const activeVersion = hasLinkedCompany
    ? (propAvatarVersion ?? syncedLogoVersion)
    : (propAvatarVersion ?? syncedAvatarVersion);

  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const [imageOwnerId, setImageOwnerId] = useState<string | null>(
    user?.id ?? null,
  );
  const [imageLoadError, setImageLoadError] = useState<boolean>(false);

  const activeObjectUrlRef = useRef<string | null>(null);
  const previousObjectUrlRef = useRef<string | null>(null);
  const pendingRevocationUrlsRef = useRef<Set<string>>(new Set());
  const previousImageUserIdRef = useRef<string | undefined>(user?.id);
  const previousImageKeyRef = useRef<string>("");

  const rawImageUrl = hasLinkedCompany
    ? effectiveCompany?.logoUrl?.trim()
    : user?.avatarUrl?.trim();

  const revokeAllUrls = () => {
    const activeUrl = activeObjectUrlRef.current;
    activeObjectUrlRef.current = null;
    if (previousObjectUrlRef.current) {
      pendingRevocationUrlsRef.current.add(previousObjectUrlRef.current);
      previousObjectUrlRef.current = null;
    }
    if (activeUrl) {
      pendingRevocationUrlsRef.current.delete(activeUrl);
      URL.revokeObjectURL(activeUrl);
    }
    pendingRevocationUrlsRef.current.forEach((url) => {
      URL.revokeObjectURL(url);
    });
    pendingRevocationUrlsRef.current.clear();
  };

  useEffect(() => {
    let isMounted = true;
    const abortController = new AbortController();

    const loadImage = async () => {
      const currentKey = `${user?.id ?? ""}:${effectiveCompany?.id ?? ""}:${hasLinkedCompany}:${rawImageUrl ?? ""}`;
      const identityChanged =
        previousImageUserIdRef.current !== user?.id ||
        previousImageKeyRef.current !== currentKey;

      previousImageUserIdRef.current = user?.id;
      previousImageKeyRef.current = currentKey;

      if (!user?.id || !rawImageUrl) {
        revokeAllUrls();
        setImageObjectUrl(null);
        setImageOwnerId(null);
        setImageLoadError(false);
        return;
      }

      if (identityChanged) {
        revokeAllUrls();
        setImageObjectUrl(null);
        setImageOwnerId(null);
        setImageLoadError(false);
      }

      try {
        const blob = hasLinkedCompany
          ? await fetchRecruiterCompanyLogoBlob(
              activeVersion,
              abortController.signal,
            )
          : await fetchRecruiterAvatarBlob(
              activeVersion,
              abortController.signal,
            );

        if (!isMounted || abortController.signal.aborted) return;
        if (blob) {
          const newUrl = URL.createObjectURL(blob);
          if (
            activeObjectUrlRef.current &&
            activeObjectUrlRef.current !== newUrl
          ) {
            pendingRevocationUrlsRef.current.add(activeObjectUrlRef.current);
            previousObjectUrlRef.current = activeObjectUrlRef.current;
          }
          activeObjectUrlRef.current = newUrl;
          setImageObjectUrl(newUrl);
          setImageOwnerId(user?.id ?? null);
          setImageLoadError(false);
        } else {
          revokeAllUrls();
          setImageObjectUrl(null);
          setImageOwnerId(null);
        }
      } catch {
        if (isMounted && !abortController.signal.aborted) {
          revokeAllUrls();
          setImageObjectUrl(null);
          setImageOwnerId(null);
          setImageLoadError(true);
        }
      }
    };

    void loadImage();

    return () => {
      isMounted = false;
      abortController.abort();
    };
  }, [
    user?.id,
    effectiveCompany?.id,
    hasLinkedCompany,
    rawImageUrl,
    activeVersion,
  ]);

  // Final unmount cleanup: release both active and pending-revocation object URLs
  useEffect(() => {
    return () => {
      revokeAllUrls();
    };
  }, []);

  const handleImageLoad = () => {
    setImageLoadError(false);
    if (activeObjectUrlRef.current) {
      pendingRevocationUrlsRef.current.delete(activeObjectUrlRef.current);
    }
    if (previousObjectUrlRef.current) {
      pendingRevocationUrlsRef.current.add(previousObjectUrlRef.current);
      previousObjectUrlRef.current = null;
    }
    pendingRevocationUrlsRef.current.forEach((url) => {
      URL.revokeObjectURL(url);
    });
    pendingRevocationUrlsRef.current.clear();
  };

  const handleImageError = () => {
    setImageLoadError(true);
    setImageObjectUrl(null);
    setImageOwnerId(null);
    revokeAllUrls();
  };

  const currentImageUrl =
    user?.id && imageOwnerId === user.id && rawImageUrl ? imageObjectUrl : null;

  const handleLogout = () => {
    void logout();
    void navigate("/login", { replace: true });
  };

  const navItems = [
    {
      id: "dashboard",
      name: "Dashboard",
      icon: LayoutGrid,
      path: "/recruiter/dashboard",
    },
    {
      id: "post-job",
      name: "Post Job",
      icon: PlusCircle,
      path: "/recruiter/post-job",
    },
    {
      id: "find-workers",
      name: "Find Workers",
      icon: Search,
      path: "/recruiter/find-workers",
    },
    {
      id: "messages",
      name: "Messages",
      icon: MessageSquare,
      path: "/recruiter/messages",
      badge: 3,
    },
    {
      id: "payments",
      name: "Payments",
      icon: CreditCard,
      path: "/recruiter/payments",
    },
    {
      id: "my-postings",
      name: "My Postings",
      icon: Briefcase,
      path: "/recruiter/my-postings",
    },
  ];

  const networkItems = [
    {
      id: "my-hires",
      name: "My Hires",
      icon: Users,
      path: "/recruiter/my-hires",
    },
  ];

  const isCurrentActive = (id: string, path: string) => {
    if (activeTab === id) return true;
    return location.pathname === path;
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full min-h-screen p-6 bg-[#f3f7fa] border-r border-slate-200/80 text-slate-700 w-64 select-none">
      {/* Brand & Main Navigation */}
      <div>
        {/* Logo */}
        <div className="flex items-center justify-between pb-8">
          <Link
            to="/recruiter/dashboard"
            className="text-2xl font-black tracking-tight text-slate-900 font-sans"
          >
            Gigly
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="p-1 rounded-md text-slate-500 hover:bg-slate-200/60 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Menu */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isCurrentActive(item.id, item.path);

            return (
              <Link
                key={item.id}
                to={item.path}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all duration-150 ${
                  active
                    ? "bg-[#1877f2] text-white shadow-sm font-semibold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`w-[18px] h-[18px] ${
                      active ? "text-white" : "text-slate-500"
                    }`}
                  />
                  <span>{item.name}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`flex items-center justify-center w-5 h-5 text-xs font-bold rounded-full ${
                      active
                        ? "bg-white text-[#1877f2]"
                        : "bg-[#1877f2] text-white"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Network Section */}
        <div className="mt-8">
          <p className="px-3.5 mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Network
          </p>
          <nav className="space-y-1">
            {networkItems.map((item) => {
              const Icon = item.icon;
              const active = isCurrentActive(item.id, item.path);

              return (
                <Link
                  key={item.id}
                  to={item.path}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all duration-150 ${
                    active
                      ? "bg-[#1877f2] text-white shadow-sm font-semibold"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                  }`}
                >
                  <Icon
                    className={`w-[18px] h-[18px] ${
                      active ? "text-white" : "text-slate-500"
                    }`}
                  />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* User Profile Card with Hover/Focus Logout Action */}
      <div className="pt-4 border-t border-slate-200/70 mt-auto group">
        <div
          className={`p-1.5 rounded-xl transition ${
            isCurrentActive("profile", "/recruiter/profile")
              ? "bg-slate-200/70"
              : "hover:bg-slate-200/40"
          }`}
        >
          <Link
            to="/recruiter/profile"
            className="flex items-center gap-3 cursor-pointer"
            aria-label="View recruiter profile"
          >
            <div className="w-10 h-10 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 ring-2 ring-white shadow-sm overflow-hidden">
              {currentImageUrl && !imageLoadError ? (
                <img
                  src={currentImageUrl}
                  alt={
                    hasLinkedCompany
                      ? effectiveCompany?.name
                        ? `${effectiveCompany.name} logo`
                        : "Company logo"
                      : displayName
                  }
                  onLoad={handleImageLoad}
                  onError={handleImageError}
                  className="w-full h-full object-cover"
                />
              ) : hasLinkedCompany ? (
                <Building2 className="w-5 h-5 text-slate-500" />
              ) : (
                <User className="w-5 h-5 text-slate-500" />
              )}
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-slate-900 truncate">
                {displayName}
              </h4>
              <p className="text-xs text-slate-500 truncate">Recruiter</p>
            </div>
          </Link>

          {/* Reveal on hover or keyboard focus-within */}
          <div className="overflow-hidden transition-all duration-200 max-h-0 opacity-0 group-hover:max-h-12 group-hover:opacity-100 group-focus-within:max-h-12 group-focus-within:opacity-100">
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2.5 w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold text-red-600 bg-red-50/90 hover:bg-red-100 transition-colors focus:outline-hidden focus:ring-2 focus:ring-red-500 cursor-pointer"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Toggle Button */}
      <div className="lg:hidden fixed top-4 left-4 z-40">
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 bg-white border border-slate-200 rounded-lg shadow-sm text-slate-700 hover:bg-slate-50"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen overflow-y-auto ${className}`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex-1 flex flex-col max-w-xs w-full bg-[#f3f7fa] z-10 shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};

export default RecruiterSidebar;
