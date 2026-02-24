import { AnimatePresence, motion } from 'framer-motion';
import { Fren } from '../types';
import { useFrens } from '../api';
import { usePrevious } from '../utils/hooks';
import Avatar from './Avatar';
import frensTableStyles from '../styles/FrensTable.module.css';

const NEW_THRESHOLD_MS = 48 * 60 * 60 * 1000;
function isNew(fren: Fren): boolean {
  if (!fren.added) return false;
  return Date.now() - new Date(fren.added).getTime() < NEW_THRESHOLD_MS;
}

interface FrensTableProps {
  searchInput: string;
  page: number;
  setModalIsOpen: (isOpen: boolean) => void;
  setSelectedFren: (fren: any) => void;
}

export default function FrensTable({
  searchInput,
  page,
  setModalIsOpen,
  setSelectedFren,
}: FrensTableProps) {
  const {
    data: frensData,
    error,
    isValidating,
  } = useFrens({
    searchInput: searchInput,
    page: page,
  });
  const prevFrensData = usePrevious(frensData);
  const { frens } = frensData || prevFrensData || {};

  if (error != null)
    return (
      <div style={{ width: '100%', textAlign: 'center' }}>
        There was an error.
      </div>
    );

  return (
    <AnimatePresence mode="wait">
      <motion.div
        animate={isValidating && !frensData ? 'loading' : 'loaded'}
        key={frens && frens.length > 0 ? frens[0].id : 'empty'}
        initial={{ opacity: 1, filter: 'blur(5px) brightness(1.05)' }}
        exit={{ opacity: 0.2, filter: 'blur(5px) brightness(1.05)' }}
        variants={{
          loading: () => ({
            opacity: 0.2,
            filter: 'blur(5px) brightness(1.05)',
          }),
          loaded: {
            opacity: 1,
            filter: 'blur(0px) brightness(1)',
          },
        }}
      >
        <FrensTablePage
          frens={frens}
          setModalIsOpen={setModalIsOpen}
          setSelectedFren={setSelectedFren}
        />
      </motion.div>
    </AnimatePresence>
  );
}

interface FrensTablePageProps {
  frens: Fren[];
  setModalIsOpen: (isOpen: boolean) => void;
  setSelectedFren: (fren: Fren) => void;
}

const FrensTablePage = ({
  frens,
  setModalIsOpen,
  setSelectedFren,
}: FrensTablePageProps) => {
  return (
    <div
      className={`${frensTableStyles.tableWrapper} ${
        frens && frens.length > 0 ? '' : frensTableStyles.noResultsWrapper
      }`}
    >
      {frens && frens.length > 0 ? (
        <table className={frensTableStyles.profiles}>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Name</th>
              <th>Placement</th>
              <th>Twitter</th>
              <th>Followers</th>
            </tr>
          </thead>
          <tbody>
            {frens.map((fren, inx) => (
              <tr key={fren.id} data-verified={fren.verified} className={fren.eth_source !== 'name' ? frensTableStyles.rowLight : ''}>
                <td>{fren.ranking?.toLocaleString('en')}</td>
                <td>
                  {fren.ens && !fren.ens.match(/^[a-z0-9.-]+(.eth)/g) ? (
                    // Don't show profile modal if the name has special characters
                    <div className={frensTableStyles.ensProfile}>
                      <Avatar
                        width={34}
                        height={34}
                        className={frensTableStyles.pfp}
                        src={'/img/av-default.png'}
                        fallbackSrc="/img/av-default.png"
                        alt=""
                        loading={inx < 10 ? 'eager' : 'lazy'}
                      />
                      <span className={frensTableStyles.ensName}>
                        {fren.ens}
                      </span>
                      {isNew(fren) && (
                        <span className={frensTableStyles.newTag}>New</span>
                      )}
                    </div>
                  ) : (
                    <div
                      className={[
                        frensTableStyles.ensProfile,
                        frensTableStyles.link,
                      ].join(' ')}
                      onClick={() => {
                        setSelectedFren(fren);
                        setModalIsOpen(true);
                      }}
                    >
                      <Avatar
                        width={34}
                        height={34}
                        className={frensTableStyles.pfp}
                        src={
                          'https://metadata.ens.domains/mainnet/avatar/' +
                          fren.ens
                        }
                        fallbackSrc="/img/av-default.png"
                        alt=""
                        loading={inx < 10 ? 'eager' : 'lazy'}
                      />
                      <span className={frensTableStyles.ensName}>
                        {fren.ens}
                      </span>
                      {isNew(fren) && (
                        <span className={frensTableStyles.newTag}>New</span>
                      )}
                    </div>
                  )}
                </td>
                <td>
                  <span
                    className={`${frensTableStyles.pill} ${
                      frensTableStyles[`pill--${fren.eth_source}`]
                    }`}
                  >
                    {fren.eth_source}
                  </span>
                </td>
                <td>
                  <a
                    className={frensTableStyles.ensProfile}
                    href={'https://twitter.com/' + fren.handle}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Avatar
                      width={34}
                      height={34}
                      className={frensTableStyles.pfp}
                      src={
                        fren.pfp ||
                        'https://unavatar.io/twitter/' +
                          fren.handle +
                          '?fallback=false'
                      }
                      fallbackSrc="/img/av-default.png"
                      alt=""
                    />
                    <span className={frensTableStyles.ensName}>
                      {'@' + fren.handle}
                    </span>
                  </a>
                </td>
                <td>{fren.followers.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className={frensTableStyles.noResults}>
          No matches found.
          <span>
            Do you have .eth in your Twitter name? <br />
            <a
              href="https://twitter.com/intent/tweet?text=%40ethleaderboard%20add%20me%20pls%20:)"
              target="_blank"
              rel="noreferrer"
            >
              Tweet at @ethleaderboard
            </a>{' '}
            to get added shortly
          </span>
        </div>
      )}
    </div>
  );
};
