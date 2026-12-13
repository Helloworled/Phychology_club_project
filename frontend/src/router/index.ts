import { createRouter, createWebHistory } from 'vue-router'
import { setupGuards } from './guards'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    requiresAdmin?: boolean
    guestOnly?: boolean
    title?: string
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash }
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      component: () => import('@/layouts/AppShell.vue'),
      children: [
        {
          path: '',
          name: 'home',
          component: () => import('@/views/HomeView.vue'),
          meta: { title: 'Home' },
        },
        {
          path: 'about',
          name: 'about',
          component: () => import('@/views/AboutView.vue'),
          meta: { title: 'About' },
        },
        {
          path: 'account-pending',
          name: 'account-pending',
          component: () => import('@/views/auth/AccountPendingView.vue'),
          meta: { title: 'Account pending deletion' },
        },
        {
          path: 'forbidden',
          name: 'forbidden',
          component: () => import('@/views/ForbiddenView.vue'),
          meta: { title: 'Not allowed' },
        },
        {
          path: 'tree-hollow',
          name: 'tree-hollow',
          component: () => import('@/views/treeHollow/TreeHollowListView.vue'),
          meta: { title: 'Tree Hollow' },
        },
        {
          path: 'tree-hollow/new',
          name: 'tree-hollow-new',
          component: () => import('@/views/treeHollow/TreeHollowEditorView.vue'),
          meta: { requiresAuth: true, title: 'New post' },
        },
        {
          path: 'tree-hollow/:postId',
          name: 'tree-hollow-detail',
          component: () => import('@/views/treeHollow/TreeHollowDetailView.vue'),
          meta: { title: 'Post' },
        },
        {
          path: 'tree-hollow/:postId/edit',
          name: 'tree-hollow-edit',
          component: () => import('@/views/treeHollow/TreeHollowEditorView.vue'),
          meta: { requiresAuth: true, title: 'Edit post' },
        },
        {
          path: 'me/posts',
          name: 'my-posts',
          component: () => import('@/views/treeHollow/MyPostsView.vue'),
          meta: { requiresAuth: true, title: 'My posts' },
        },
        {
          path: 'me/posts/:postId',
          name: 'my-post-detail',
          component: () => import('@/views/treeHollow/MyPostDetailView.vue'),
          meta: { requiresAuth: true, title: 'My post' },
        },
        {
          path: 'bottles',
          name: 'bottles',
          component: () => import('@/views/bottles/BottleHubView.vue'),
          meta: { requiresAuth: true, title: 'Floating Bottles' },
        },
        {
          path: 'bottles/new',
          name: 'bottle-new',
          component: () => import('@/views/bottles/BottleEditorView.vue'),
          meta: { requiresAuth: true, title: 'Release a bottle' },
        },
        {
          path: 'bottles/:bottleId',
          name: 'bottle-detail',
          component: () => import('@/views/bottles/BottleDetailView.vue'),
          meta: { requiresAuth: true, title: 'Bottle' },
        },
        {
          path: 'bottles/:bottleId/edit',
          name: 'bottle-edit',
          component: () => import('@/views/bottles/BottleEditorView.vue'),
          meta: { requiresAuth: true, title: 'Edit bottle' },
        },
        {
          path: 'notifications',
          name: 'notifications',
          component: () => import('@/views/notifications/NotificationsView.vue'),
          meta: { requiresAuth: true, title: 'Notifications' },
        },
        {
          path: 'settings/profile',
          name: 'profile',
          component: () => import('@/views/settings/ProfileView.vue'),
          meta: { requiresAuth: true, title: 'Profile' },
        },
        {
          path: 'settings/blocks',
          name: 'blocks',
          component: () => import('@/views/settings/BlocksView.vue'),
          meta: { requiresAuth: true, title: 'Blocked users' },
        },
        {
          path: 'admin',
          component: () => import('@/layouts/AdminLayout.vue'),
          meta: { requiresAdmin: true },
          children: [
            {
              path: '',
              name: 'admin-home',
              component: () => import('@/views/admin/AdminHomeView.vue'),
              meta: { requiresAdmin: true, title: 'Admin' },
            },
            {
              path: 'users',
              name: 'admin-users',
              component: () => import('@/views/admin/AdminUsersView.vue'),
              meta: { requiresAdmin: true, title: 'Admin · Users' },
            },
            {
              path: 'users/:userId',
              name: 'admin-user-detail',
              component: () => import('@/views/admin/AdminUserDetailView.vue'),
              meta: { requiresAdmin: true, title: 'Admin · User' },
            },
            {
              path: 'reports',
              name: 'admin-reports',
              component: () => import('@/views/admin/AdminReportsView.vue'),
              meta: { requiresAdmin: true, title: 'Admin · Reports' },
            },
            {
              path: 'reports/:reportId',
              name: 'admin-report-detail',
              component: () => import('@/views/admin/AdminReportDetailView.vue'),
              meta: { requiresAdmin: true, title: 'Admin · Report' },
            },
          ],
        },
        {
          path: ':pathMatch(.*)*',
          name: 'not-found',
          component: () => import('@/views/NotFoundView.vue'),
          meta: { title: 'Not found' },
        },
      ],
    },
    {
      path: '/',
      component: () => import('@/layouts/AuthLayout.vue'),
      children: [
        {
          path: 'login',
          name: 'login',
          component: () => import('@/views/auth/LoginView.vue'),
          meta: { guestOnly: true, title: 'Sign in' },
        },
        {
          path: 'register',
          name: 'register',
          component: () => import('@/views/auth/RegisterView.vue'),
          meta: { guestOnly: true, title: 'Create account' },
        },
        {
          path: 'verify-email',
          name: 'verify-email',
          component: () => import('@/views/auth/VerifyEmailView.vue'),
          meta: { title: 'Verify email' },
        },
        {
          path: 'forgot-password',
          name: 'forgot-password',
          component: () => import('@/views/auth/ForgotPasswordView.vue'),
          meta: { title: 'Forgot password' },
        },
        {
          path: 'reset-password',
          name: 'reset-password',
          component: () => import('@/views/auth/ResetPasswordView.vue'),
          meta: { title: 'Reset password' },
        },
      ],
    },
  ],
})

setupGuards(router)

export default router
