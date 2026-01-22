let sidebarOpen = $state(true);

export function getSidebarOpen() {
	return sidebarOpen;
}

export function setSidebarOpen(value: boolean) {
	sidebarOpen = value;
}

export function toggleSidebar() {
	sidebarOpen = !sidebarOpen;
}
