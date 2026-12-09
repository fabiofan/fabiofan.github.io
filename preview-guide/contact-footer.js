const entries = [
  { name:'邮箱', icon:'mail', value:'fabiooofan@gmail.com', href:'mailto:fabiooofan@gmail.com' },
  { name:'电话', icon:'phone', value:'186 1047 8101', href:'tel:+8618610478101' },
  { name:'微信号', icon:'wechat', value:'351621666' },
];

function mountContacts() {
  const works = document.getElementById('works');
  if (!works || works.querySelector('.works-contact')) return;
  const contact = document.createElement('address');
  contact.className = 'works-contact';
  contact.setAttribute('aria-label','联系方式');
  const content = document.createElement('div');
  content.className = 'works-contact-content';
  const heading = document.createElement('p');
  heading.className = 'works-contact-heading';
  heading.innerHTML = `
    <span class="works-contact-label" lang="en">CONTACT</span>
    <span class="works-contact-name"><fu-phrase class="fu-phrase">范文博</fu-phrase></span>
    <span class="works-contact-name-en" lang="en">Fan Wenbo</span>`;
  const items = document.createElement('div');
  items.className = 'works-contact-items';
  const status = document.createElement('span');
  status.className = 'sr-only';
  status.setAttribute('role','status');
  let feedbackTimer;

  for (const {name,icon,value,href} of entries) {
    const item = document.createElement(href ? 'a' : 'button');
    item.className = 'works-contact-link';
    item.setAttribute('aria-label', (href ? '' : '复制') + name + ' ' + value);
    const mark = document.createElement('span');
    mark.className = 'works-contact-icon works-contact-icon--' + icon;
    mark.setAttribute('aria-hidden','true');
    const text = document.createElement('span');
    text.className = 'works-contact-value';
    text.textContent = value;
    item.append(mark,text);
    if (href) {
      item.href = href;
    } else {
      item.type = 'button';
      item.addEventListener('click',async () => {
        try {
          await navigator.clipboard.writeText(value);
          item.setAttribute('data-copied','');
          status.textContent = '微信号已复制';
          clearTimeout(feedbackTimer);
          feedbackTimer = setTimeout(() => {
            item.removeAttribute('data-copied');
            status.textContent = '';
          },2200);
        } catch {
          const range = document.createRange();
          range.selectNodeContents(text);
          const selection = getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
          status.textContent = '已选中微信号';
        }
      });
    }
    items.append(item);
  }
  content.append(heading,items);
  contact.append(content,status);
  works.append(contact);
}

if (window.portfolioWorksMounted) mountContacts();
else window.addEventListener('portfolio:works-mounted',mountContacts,{once:true});
