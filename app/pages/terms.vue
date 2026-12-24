<script setup lang="ts">
import { termsOfService } from '~/content/legal/terms'

definePageMeta({ layout: false })
</script>

<template>
  <MarketingLegalDocument :document="termsOfService" />
</template>
