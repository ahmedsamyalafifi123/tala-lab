import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function proxy(req: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: req.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            req.cookies.set(name, value),
          );
          response = NextResponse.next({
            request: req,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const path = req.nextUrl.pathname;

  // Lab portal protection
  // Matches /slug or /slug/something, but avoids reserved paths
  const reservedPaths = [
    "login", 
    "signup", 
    "api", 
    "_next", 
    "manager", 
    "static", 
    "assets", 
    "public", 
    "favicon.ico", 
    "logo.png", 
    "logo.webp",
    "robots.txt",
    "sitemap.xml",
  ];
  const firstSegment = path.split('/')[1];

  // Quick exit for static assets and reserved paths
  if (!firstSegment || reservedPaths.includes(firstSegment) || path.includes('.')) {
    return response;
  }

  // ONLY call getUser() after we know it's a path that might need it
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // If user is authenticated, pass user ID to downstream components via headers
  // to avoid redundant getUser() calls in layouts/pages
  if (user) {
    response.headers.set("x-user-id", user.id);
    response.headers.set("x-user-email", user.email || "");
  }

  // Redirect logged-in users away from login page
  if (path === "/login" && user) {
    const { data: labUser } = await supabase
      .from("lab_users")
      .select("is_manager, labs(slug)")
      .eq("user_id", user.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    if (labUser) {
      if (labUser.is_manager) {
        const redirectResponse = NextResponse.redirect(new URL("/manager/dashboard", req.url));
        return redirectResponse;
      }
      if ((labUser.labs as unknown as { slug?: string } | null)?.slug) {
        const redirectResponse = NextResponse.redirect(new URL(`/${(labUser.labs as unknown as { slug: string }).slug}`, req.url));
        return redirectResponse;
      }
    }
  }

  // Manager portal protection
  if (path.startsWith("/manager")) {
    if (!user) {
      return NextResponse.redirect(new URL("/login", req.url));
    }

    // Check if user is manager
    const { data: labUser } = await supabase
      .from("lab_users")
      .select("is_manager, status")
      .eq("user_id", user.id)
      .eq("is_manager", true)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    if (!labUser) {
      return NextResponse.redirect(
        new URL("/login?error=unauthorized", req.url),
      );
    }
  }

    // It's likely a lab slug
    const labSlug = firstSegment;

    // Skip validation for login page inside lab (/lab-slug/login)
    // and strictly check if it IS the login page
    if (path === `/${labSlug}/login`) {
      // Still validate lab exists
      const { data: lab } = await supabase
        .from("labs")
        .select("uuid, slug")
        .eq("slug", labSlug)
        .eq("status", "active")
        .single();

      if (!lab) {
        return NextResponse.redirect(
          new URL("/login?error=invalid_lab", req.url),
        );
      }

      // If user is logged in and member of this lab, redirect to dashboard
      if (user) {
        const { data: member } = await supabase
          .from("lab_users")
          .select("id")
          .eq("user_id", user.id)
          .eq("lab_id", lab.uuid)
          .eq("status", "active")
          .maybeSingle();

        if (member) {
          return NextResponse.redirect(new URL(`/${labSlug}`, req.url));
        }
      }

      // Store lab context in headers for the page to use
      response.headers.set("x-lab-id", lab.uuid);
      response.headers.set("x-lab-slug", lab.slug);
      return response;
    }

    console.log("Middleware: Checking lab slug:", labSlug);
    // For non-login pages in the lab portal
    const { data: lab, error } = await supabase
      .from("labs")
      .select("uuid, slug, status")
      .eq("slug", labSlug)
      .limit(1)
      .maybeSingle();

    console.log(`Middleware: Lab result for ${labSlug}:`, lab ? "Found" : "Not Found", error ? error.message : "No Error");
    
    if (lab) console.log("Middleware: Lab status:", lab.status);
    if (user) console.log("Middleware: User ID:", user.id);

    if (error || !lab) {
        return NextResponse.redirect(
            new URL("/login?error=invalid_lab", req.url),
        );
    }

    // Check authentication
    if (!user) {
      // If lab is not active, prevent visiting login page (looks like it doesn't exist)
      if (lab.status !== "active") {
         return NextResponse.redirect(new URL("/login?error=invalid_lab", req.url));
      }
      return NextResponse.redirect(new URL(`/${labSlug}/login`, req.url));
    }

    // Check if user has access (Manager OR Member)
    // 1. Check if manager (global)
    const { data: managerCheck } = await supabase
      .from("lab_users")
      .select("is_manager")
      .eq("user_id", user.id)
      .eq("is_manager", true)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    if (managerCheck) {
        // User is a manager, allow access
        response.headers.set("x-lab-id", lab.uuid);
        response.headers.set("x-lab-slug", lab.slug);
        response.headers.set("x-user-role", "manager");
        return response;
    }

    // 2. If not manager, must be a member of this lab
    const { data: labUser } = await supabase
      .from("lab_users")
      .select("role, status, is_manager")
      .eq("user_id", user.id)
      .eq("lab_id", lab.uuid)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    if (!labUser) {
      return NextResponse.redirect(
        new URL("/login?error=unauthorized", req.url),
      );
    }

    // If lab is suspended, ONLY allow managers
    if (lab.status !== "active") {
        if (!labUser.is_manager) {
            return NextResponse.redirect(
                new URL("/login?error=invalid_lab", req.url),
            );
        }
        // If manager, allow access (proceed)
        console.log("Middleware: Allowing manager access to suspended lab");
    }

    // Store lab context in headers
    response.headers.set("x-lab-id", lab.uuid);
    response.headers.set("x-lab-slug", lab.slug);
    response.headers.set("x-user-role", labUser.role);

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder files (.svg, .png, .jpg, .jpeg, .gif, .webp, .ttf, .woff, .woff2, .mp4, .json)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ttf|woff|woff2|mp4|json|ico|txt)$).*)',
  ],
};
