import { defineComponent, h } from 'vue';
import UserCard from './UserCard.vue';

export const Default = defineComponent(() => () => h(UserCard, { userId: 1 }));

// Parametric story: receives JSON args from mount(id, { args }).
export const WithArgs = defineComponent({
  props: { args: { type: Object, default: undefined } },
  setup(props) {
    return () => h(UserCard, { userId: (props.args as { userId?: number } | undefined)?.userId ?? 1 });
  },
});
