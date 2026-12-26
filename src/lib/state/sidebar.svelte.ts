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

export function closeSidebarOnPhone(): void {
	if (matchMedia('(max-width: 767px)').matches) sidebarOpen = false;
}
