import { YEAR } from './plan.mjs';

async function result(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export function accountStore(client, userId) {
  const settings = () => client.from('reading_plan_settings');
  const owner = { user_id: userId, plan_year: YEAR };
  return {
    plan() {
      return result(client.from('days_2027')
        .select('day_number,main_reading,supplemental_reading,reflection,thankful_prompt,video_url,video_title')
        .order('day_number'));
    },
    settings() {
      return result(settings().select('start_date,last_viewed_day').match(owner).maybeSingle());
    },
    async begin(date) {
      // Never overwrite a date chosen on another device while this welcome screen was open.
      const { error } = await settings().insert({ ...owner, start_date: date, last_viewed_day: 1 });
      if (error && error.code !== '23505') throw error;
      const saved = await this.settings();
      if (!saved?.start_date) throw new Error('Start date was not saved');
      return saved;
    },
    visit(day) {
      return result(settings().update({ last_viewed_day: day }).match(owner)
        .select('last_viewed_day').single());
    },
    async progress() {
      const rows = [];
      const size = 500;
      while (true) {
        const page = await result(client.from('progress_2027')
          .select('day_number,reading_key,completed').eq('user_id', userId)
          .order('day_number').order('reading_key').range(rows.length, rows.length + size - 1));
        rows.push(...page);
        if (page.length < size) return rows;
      }
    },
    async mark(day, key, checked) {
      const saved = await result(client.from('progress_2027')
        .upsert({ user_id: userId, day_number: day, reading_key: key, completed: checked },
          { onConflict: 'user_id,day_number,reading_key' })
        .select('completed').single());
      if (saved.completed !== checked) throw new Error('Completion was not saved');
    }
  };
}
