<script setup lang="ts">
import { promptPrivacy } from '~/constants/prompt-privacy'

const { isOpen, returnTo } = useLoginModal()
const route = useRoute()
const development = import.meta.dev
const privacy = ref(false)
const unavailable = ref(false)
const panel = useTemplateRef('panel')
const title = 'Sign in to Wrapped'
const subtitle = 'Save your report and manage sharing.'

watch(isOpen, (open) => {
  if (open) {
    privacy.value = false
    unavailable.value = false
  }
})

async function showPrivacy(show: boolean) {
  privacy.value = show
  await nextTick()
  panel.value?.querySelector<HTMLElement>(show ? '.back' : '.privacy')?.focus()
}

function escape(event: KeyboardEvent) {
  if (!privacy.value) return
  event.preventDefault()
  void showPrivacy(false)
}
</script>

<template>
  <UModal
    v-if="route.path === '/'"
    v-model:open="isOpen"
    :title="privacy ? 'Privacy Policy' : title"
    :description="privacy ? undefined : subtitle"
    :content="{ onEscapeKeyDown: escape }"
    :ui="{
      overlay: 'z-50 bg-neutral-950/20 backdrop-blur-[1.5px] motion-reduce:animate-none!',
      content: 'z-50 max-w-[420px] max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-24px)] bg-transparent rounded-none overflow-visible ring-0 shadow-none divide-y-0 motion-reduce:animate-none!',
    }"
  >
    <template #content="{ close }">
      <section ref="panel" class="wrapped-login">
        <UButton class="dismiss" color="neutral" variant="ghost" aria-label="Close" icon="i-lucide-x" @click="close" />
        <div v-show="!privacy">
          <div class="intro">
            <div class="picture" aria-hidden="true">
              <div class="letter" />
              <i class="spark" /><i class="spark" /><i class="spark" />
            </div>
            <h2>{{ title }}</h2>
            <p class="subtitle">{{ subtitle }}</p>
          </div>

          <!-- Local development skips the Clerk plugin. Never simulate a session. -->
          <div v-if="development" class="providers">
            <UButton class="provider google" color="neutral" variant="ghost" @click="unavailable = true">
              Continue with Google
            </UButton>
            <UButton class="provider github" color="neutral" variant="ghost" @click="unavailable = true">
              Continue with GitHub
            </UButton>
            <UiAsyncState :status="unavailable ? 'error' : 'ready'">
              <template #error>
                <p role="alert" class="text-sm">Sign in is unavailable in local development.</p>
              </template>
            </UiAsyncState>
          </div>
          <LazyAuthClerkLoginPanel v-else wrapped :destination="returnTo" />

          <p class="notice">
            <UIcon name="i-lucide-lock-keyhole" class="size-4 shrink-0" aria-hidden="true" />
            Signing in won’t publish your report.
          </p>
          <UButton class="privacy" variant="link" @click="showPrivacy(true)">Privacy Policy</UButton>
        </div>
        <div v-if="privacy" class="policy">
          <h2>Privacy Policy</h2>
          <p>Clerk handles sign-in through Google or GitHub. Signing in won’t publish your report.</p>
          <p>CodeToken Wrapped processes your AI coding history on your device. Your conversations, prompts, source code and raw logs stay on your device.</p>
          <h3>What can my agent send to CodeToken Wrapped?</h3>
          <p v-for="paragraph in promptPrivacy.uploadNotice" :key="paragraph">{{ paragraph }}</p>
          <UButton class="provider back" color="neutral" variant="ghost" @click="showPrivacy(false)">Back to sign in</UButton>
        </div>
      </section>
    </template>
  </UModal>
  <UModal v-else v-model:open="isOpen" title="Welcome back" description="Sign in or create an account to continue.">
    <template #body><AuthLoginPanel :destination="returnTo" /></template>
  </UModal>
</template>

<style src="~/assets/css/wrapped-login.css"></style>
