import * as filter from './filter'
import * as whitelist from './whitelist'
import * as sanitize from './sanitize'
import * as escape from './escape'
import * as event2 from './event2'
import * as url from './url'
import * as dompur from './dompur'
import * as style from './style'
import * as svg from './svg'
import * as mathml from './mathml'
import * as mutation from './mutation'
import * as template from './template'
import * as attr from './attr'
import * as comment from './comment'
import * as jsonp from './jsonp'
import * as blind from './blind'
import * as score from './score'
import * as batch from './batch'

const DOMAINS = {
  filter,
  whitelist,
  sanitize,
  escape,
  event2,
  url,
  dompur,
  style,
  svg,
  mathml,
  mutation,
  template,
  attr,
  comment,
  jsonp,
  blind,
  score,
  batch,
}

export function domainFor(key: string) {
  const domain = DOMAINS[key as keyof typeof DOMAINS]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
