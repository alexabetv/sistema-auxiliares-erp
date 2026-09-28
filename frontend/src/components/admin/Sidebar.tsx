import { useSession, signOut } from "next-auth/react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Home, LogOut, ChevronUp } from "lucide-react";
import Link from "next/link";
import TvnLogo from "@/components/ui/TvnLogo";

const menuItems = [
  { title: "Inicio", url: "/admin", icon: Home },
];

export function AppSidebar() {
  const { data: session } = useSession();

  return (
    <Sidebar variant="sidebar" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="data-[slot=sidebar-menu-button]:!p-1.5"
            >
              <a href="/">
                <TvnLogo width={50} />
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menú</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {menuItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild>
                    <Link href={item.url}>
                      <item.icon className="w-5 h-5" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="py-4 flex flex-col items-center border-t">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton className="w-full flex items-center px-4 py-2">
              <Avatar className="w-8 h-8">
                <AvatarImage
                  src={session?.user?.image || "https://github.com/shadcn.png"}
                  alt="User Avatar"
                />
                <AvatarFallback>
                  {session?.user?.name?.charAt(0) || "U"}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col ml-3 truncate">
                <span className="text-sm font-medium">
                  {session?.user?.name || "Usuario"}
                </span>
                {session?.user?.rut && (
                  <span className="text-xs text-gray-500 truncate">
                    RUT: {session.user.rut}
                  </span>
                )}
              </div>
              <ChevronUp className="ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" className="w-52">
            <DropdownMenuLabel>
              <div className="flex flex-col">
                <span>{session?.user?.name || "Usuario"}</span>
                <span className="text-xs text-muted-foreground">
                  {session?.user?.email}
                </span>
                {session?.user?.rut && (
                  <span className="text-xs text-muted-foreground">
                    RUT: {session.user.rut}
                  </span>
                )}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuItem onClick={() => signOut()}>
              <LogOut className="w-5 h-5 mr-2" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
